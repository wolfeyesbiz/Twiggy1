import { GoogleGenAI } from '@google/genai';
import { getDb, mapDishRow, mapRestaurantRow } from './db.ts';
import { sanitizeUntrustedDescription } from './security.ts';

interface IndexedDoc {
  dishId: string;
  restaurantId: string;
  text: string;
  tokens: string[];
  termFreq: Map<string, number>;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'something', 'want', 'need',
  'order', 'give', 'get', 'find', 'show', 'please', 'under', 'less', 'than', 'minutes',
  'min', 'arrives', 'delivery', 'food', 'meal', 'dish', 'restaurant', 'near', 'nearby',
  'are', 'you', 'can', 'have', 'about',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

let indexCache: {
  docs: IndexedDoc[];
  idf: Map<string, number>;
  avgDocLen: number;
} | null = null;

function buildLexicalIndex() {
  if (indexCache) return indexCache;
  const db = getDb();
  const rRows = db.prepare('SELECT * FROM restaurants').all() as Array<Record<string, unknown>>;
  const rMap = new Map(rRows.map((r) => [String(r.id), mapRestaurantRow(r)]));
  const dRows = db.prepare('SELECT * FROM dishes').all() as Array<Record<string, unknown>>;

  const docs: IndexedDoc[] = [];
  const df = new Map<string, number>();
  let totalLen = 0;

  for (const row of dRows) {
    const d = mapDishRow(row);
    const r = rMap.get(d.restaurant_id);
    if (!r) continue;
    const safeDesc = sanitizeUntrustedDescription(r.description).clean_text;
    const text = [
      d.name,
      d.category,
      d.description,
      d.ingredients.join(' '),
      d.veg_type,
      d.jain_friendly ? 'jain friendly' : '',
      d.spice_level >= 4 ? 'spicy fiery hot' : d.spice_level === 3 ? 'medium spiced' : 'mild light',
      r.name,
      r.cuisine,
      r.city,
      safeDesc,
    ].join(' ');
    const tokens = tokenize(text);
    const tf = new Map<string, number>();
    for (const t of tokens) {
      tf.set(t, (tf.get(t) ?? 0) + 1);
    }
    for (const uniq of tf.keys()) {
      df.set(uniq, (df.get(uniq) ?? 0) + 1);
    }
    totalLen += tokens.length;
    docs.push({
      dishId: d.id,
      restaurantId: r.id,
      text,
      tokens,
      termFreq: tf,
    });
  }

  const N = Math.max(1, docs.length);
  const idf = new Map<string, number>();
  for (const [term, count] of df.entries()) {
    idf.set(term, Math.log(1 + (N - count + 0.5) / (count + 0.5)));
  }

  indexCache = {
    docs,
    idf,
    avgDocLen: totalLen / N,
  };
  return indexCache;
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

const embeddingCache = new Map<string, number[]>();

/**
 * Hybrid RAG retrieval:
 * 1) Always executes fast deterministic BM25 scoring across all 3,000 dishes.
 * 2) Optionally re-ranks top candidates with Gemini embeddings (`gemini-embedding-2`)
 *    when `GEMINI_API_KEY` is configured.
 *
 * CRITICAL SAFETY BOUNDARY: RAG only returns relevance boosts for discovery.
 * Dietary, allergen, price, ETA, and open-status rules are strictly enforced in SQL/commerce code.
 */
export async function retrieveSemanticDishBoosts(
  query: string,
  topK = 80,
): Promise<{ boosts: Map<string, number>; method: 'bm25+gemini_embeddings' | 'bm25' }> {
  const boosts = new Map<string, number>();
  const trimmed = query.trim();
  if (!trimmed) return { boosts, method: 'bm25' };

  const { docs, idf, avgDocLen } = buildLexicalIndex();
  const qTokens = tokenize(trimmed);
  if (qTokens.length === 0) return { boosts, method: 'bm25' };

  const k1 = 1.5;
  const b = 0.75;
  const scored: Array<{ doc: IndexedDoc; score: number }> = [];

  for (const doc of docs) {
    let score = 0;
    const dl = doc.tokens.length;
    for (const q of qTokens) {
      const f = doc.termFreq.get(q);
      if (!f) continue;
      const termIdf = idf.get(q) ?? 0;
      score += termIdf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * dl) / avgDocLen)));
    }
    if (score > 0) scored.push({ doc, score });
  }

  scored.sort((a, b2) => b2.score - a.score);
  const candidates = scored.slice(0, topK);
  if (candidates.length === 0) return { boosts, method: 'bm25' };

  const maxScore = candidates[0].score || 1;
  for (const c of candidates) {
    boosts.set(c.doc.dishId, c.score / maxScore);
  }

  // Optional Gemini embedding semantic re-ranking on top 16 candidates
  if (process.env.GEMINI_API_KEY && candidates.length > 0) {
    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const top = candidates.slice(0, 12);
      const textsToEmbed: string[] = [];
      const missingIndices: number[] = [];

      let qVec = embeddingCache.get(`q:${trimmed}`);
      if (!qVec) {
        textsToEmbed.push(trimmed);
        missingIndices.push(-1);
      }
      for (let i = 0; i < top.length; i++) {
        if (!embeddingCache.has(top[i].doc.dishId)) {
          textsToEmbed.push(top[i].doc.text.slice(0, 400));
          missingIndices.push(i);
        }
      }

      if (textsToEmbed.length > 0) {
        const res = await ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: textsToEmbed,
        });
        const embs = res.embeddings ?? [];
        for (let i = 0; i < missingIndices.length; i++) {
          const vals = embs[i]?.values;
          if (!vals) continue;
          if (missingIndices[i] === -1) {
            qVec = vals;
            embeddingCache.set(`q:${trimmed}`, vals);
          } else {
            embeddingCache.set(top[missingIndices[i]].doc.dishId, vals);
          }
        }
      }

      if (qVec) {
        for (const c of top) {
          const dVec = embeddingCache.get(c.doc.dishId);
          if (dVec) {
            const sim = Math.max(0, cosineSimilarity(qVec, dVec));
            const prev = boosts.get(c.doc.dishId) ?? 0;
            boosts.set(c.doc.dishId, prev * 0.45 + sim * 0.55);
          }
        }
        return { boosts, method: 'bm25+gemini_embeddings' };
      }
    } catch {
      // Gracefully retain deterministic BM25 ranking if embedding API is unavailable
    }
  }

  return { boosts, method: 'bm25' };
}
