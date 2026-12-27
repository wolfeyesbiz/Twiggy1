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

export async function retrieveSemanticDishBoosts(
  query: string,
  topK = 80,
): Promise<{ boosts: Map<string, number>; method: 'bm25' }> {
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

  return { boosts, method: 'bm25' };
}
