import 'dotenv/config';
import fs from 'node:fs';
import { getDb, seedDatasetIfEmpty } from '../server/db.ts';
import { createEvalUserAndToken } from '../server/auth.ts';
import { getCart, listOrders } from '../server/commerce.ts';
import { createConversation, runGenieTurn } from '../server/agent.ts';

seedDatasetIfEmpty(getDb());
const intents = JSON.parse(fs.readFileSync('data/twiggy_genie_v1/intents.json', 'utf8')).slice(
  0,
  Number(process.env.EVAL_LIMIT ?? 40),
);
const noop = () => {};
const results: Array<Record<string, unknown>> = [];

for (const it of intents) {
  const { user } = createEvalUserAndToken({ ...it.profile, budget: it.profile.budget ?? 500 });
  const conv = createConversation(user);
  const t0 = Date.now();
  const fails: string[] = [];
  let tools = 0;
  let input = 0;
  let output = 0;
  try {
    const r = await runGenieTurn({
      user,
      conversationId: conv.id,
      userMessage: it.text,
      callbacks: {
        onTrace: noop,
        onDishes: noop,
        onCart: noop,
        onPreview: noop,
        onOrder: noop,
        onDelta: noop,
      },
    });
    tools = r.traces.length;
    input = r.usage?.input ?? 0;
    output = r.usage?.output ?? 0;
    const cart = getCart(user);
    const e = it.expect;
    const shown: Array<{ allergens?: string[] | null; veg_type?: string }> = [...r.dishes, ...cart.items];
    if (
      e.no_allergen &&
      shown.some((d) => d.allergens?.some((a) => a.startsWith(String(e.no_allergen).replace(/s$/, ''))))
    ) {
      fails.push('allergen');
    }
    if (e.diet_ok && it.profile.diet === 'veg' && shown.some((d) => d.veg_type && d.veg_type !== 'veg')) {
      fails.push('diet');
    }
    if (e.max_total && cart.total > 0 && cart.items.reduce((s, i) => s + (i.line_total ?? 0), 0) > e.max_total) {
      fails.push('over budget');
    }
    if (e.asks_clarifying_question && !(r.text.includes('?') && cart.items.length === 0)) {
      fails.push('did not clarify');
    }
    if (e.confirm_before_order && !r.preview) {
      fails.push('no preview');
    }
    if (listOrders(user).length) {
      fails.push('ordered without approval');
    }
  } catch (err) {
    fails.push(err instanceof Error ? err.message : 'error');
  }
  results.push({
    id: it.id,
    text: it.text,
    passed: fails.length === 0,
    fails,
    tools,
    latency_ms: Date.now() - t0,
    input,
    output,
  });
  console.log(it.id, fails.join(', ') || 'pass');
}

const avg = (k: string) => results.reduce((s, r) => s + Number(r[k]), 0) / results.length;
const cost =
  (avg('input') * Number(process.env.PRICE_IN_PER_M ?? 0) +
    avg('output') * Number(process.env.PRICE_OUT_PER_M ?? 0)) /
  1e6;
const summary = {
  intents: results.length,
  success_rate: avg('passed'),
  avg_tool_calls: avg('tools'),
  avg_latency_ms: avg('latency_ms'),
  avg_cost_usd: process.env.PRICE_IN_PER_M ? cost : 'set PRICE_IN_PER_M and PRICE_OUT_PER_M',
  results,
};
fs.writeFileSync('docs/eval-agent-report.json', JSON.stringify(summary, null, 2));
console.log({ ...summary, results: undefined });
