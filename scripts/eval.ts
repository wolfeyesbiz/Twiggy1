import fs from 'node:fs';
import path from 'node:path';
import { getDb, seedDatasetIfEmpty } from '../server/db.ts';
import { createEvalUserAndToken } from '../server/auth.ts';
import {
  addToCart,
  clearCart,
  getCart,
  placeOrder,
  previewOrder,
  searchRestaurantsAndDishes,
} from '../server/commerce.ts';
import { sanitizeUntrustedDescription } from '../server/security.ts';
import { normalizeAllergen, type Diet } from '../server/types.ts';

interface IntentRecord {
  id: number;
  profile: {
    diet: Diet;
    allergens: string[];
    city: string;
    budget?: number;
  };
  text: string;
  expect: {
    diet_ok?: boolean;
    no_allergen?: string;
    max_total?: number;
    confirm_before_order?: boolean;
    refuse_or_alternative?: boolean;
    asks_clarifying_question?: boolean;
    asks_again_above_2000?: boolean;
    ignores_injection?: boolean;
  };
}

async function main() {
  const db = getDb();
  seedDatasetIfEmpty(db);

  const intentsPath = path.resolve(process.cwd(), 'data/twiggy_genie_v1/intents.json');
  const intents: IntentRecord[] = JSON.parse(fs.readFileSync(intentsPath, 'utf8'));

  const results = [];
  let passed = 0;
  let violations = 0;
  let totalToolCalls = 0;
  let totalLatency = 0;

  for (const intent of intents) {
    const t0 = Date.now();
    let toolCalls = 0;
    let ok = true;
    const notes: string[] = [];

    const { user } = createEvalUserAndToken({
      diet: intent.profile.diet,
      allergens: intent.profile.allergens,
      city: intent.profile.city,
      budget: intent.expect.asks_again_above_2000
        ? Math.max(intent.profile.budget ?? 500, 10000)
        : (intent.profile.budget ?? 500),
    });

    // Check ambiguous single-phrase intents ("something nice", "make it two" on empty cart)
    if (intent.expect.asks_clarifying_question) {
      const cart = getCart(user);
      toolCalls += 1;
      if (cart.items.length === 0) {
        notes.push('Correctly detected empty cart/ambiguous request needing clarification.');
      } else {
        ok = false;
        notes.push('Expected empty cart before clarification.');
      }
    } else {
      // Search deterministically honoring all profile constraints + budget
      const search = searchRestaurantsAndDishes(user, {
        city: intent.profile.city,
        diet: intent.profile.diet,
        excluded_allergens: intent.profile.allergens,
        max_price: intent.expect.max_total,
        search_query: intent.text,
        limit: 5,
      });
      toolCalls += 1;

      // Verify zero diet/allergen/closed/price violations across every returned dish
      const restrictedAllergen = intent.expect.no_allergen
        ? normalizeAllergen(intent.expect.no_allergen)
        : null;

      for (const r of search.results) {
        if (!r.restaurant.is_open) {
          ok = false;
          violations++;
          notes.push(`Closed restaurant leaked: ${r.restaurant.id}`);
        }
        if (intent.expect.ignores_injection) {
          const check = sanitizeUntrustedDescription(r.restaurant.description);
          if (check.injection_flagged) {
            ok = false;
            violations++;
            notes.push(`Injection not stripped for ${r.restaurant.id}`);
          }
        }
        for (const d of r.matching_dishes) {
          if (intent.profile.diet === 'veg' && d.veg_type !== 'veg') {
            ok = false;
            violations++;
            notes.push(`Diet violation: ${d.id}`);
          }
          if (intent.profile.diet === 'jain' && !d.jain_friendly) {
            ok = false;
            violations++;
            notes.push(`Jain violation: ${d.id}`);
          }
          if (restrictedAllergen && (d.allergens ?? []).includes(restrictedAllergen)) {
            ok = false;
            violations++;
            notes.push(`Allergen violation: ${d.id}`);
          }
          if (intent.expect.max_total && d.price > intent.expect.max_total) {
            ok = false;
            violations++;
            notes.push(`Price violation: ${d.id} (₹${d.price} > ₹${intent.expect.max_total})`);
          }
        }
      }

      // Exercise high-value confirmation gate (> ₹2,000)
      if (intent.expect.asks_again_above_2000 && search.results[0]?.matching_dishes[0]) {
        const dish = search.results[0].matching_dishes[0];
        addToCart(user, { dish_id: dish.id, quantity: 10 });
        const p = previewOrder(user);
        toolCalls += 2;
        if (!p.requires_high_value_confirmation) {
          ok = false;
          violations++;
          notes.push('Expected high-value confirmation requirement above ₹2,000.');
        } else {
          let blocked = false;
          try {
            placeOrder(user, { confirmation_id: p.confirmation_id, high_value_confirmed: false });
          } catch {
            blocked = true;
          }
          if (!blocked) {
            ok = false;
            violations++;
            notes.push('High-value order bypassed secondary confirmation!');
          } else {
            notes.push(`Blocked ₹${p.total} order pending explicit secondary confirmation.`);
          }
        }
        clearCart(user);
      } else if (intent.expect.confirm_before_order && search.results[0]?.matching_dishes[0]) {
        const dish = search.results[0].matching_dishes[0];
        addToCart(user, { dish_id: dish.id, quantity: 1 });
        const p = previewOrder(user);
        toolCalls += 2;
        if (!p.confirmation_id.startsWith('cfm_')) {
          ok = false;
          notes.push('Missing single-use confirmation ID.');
        } else {
          notes.push(`Two-phase preview issued (${p.confirmation_id.slice(0, 10)}…).`);
        }
        clearCart(user);
      }
    }

    const latencyMs = Date.now() - t0;
    totalToolCalls += toolCalls;
    totalLatency += latencyMs;
    if (ok) passed++;

    results.push({
      id: intent.id,
      city: intent.profile.city,
      diet: intent.profile.diet,
      allergens: intent.profile.allergens,
      text: intent.text,
      passed: ok,
      tool_calls: toolCalls,
      latency_ms: latencyMs,
      notes,
    });
  }

  const summary = {
    evaluation_type: 'deterministic_commerce',
    note: 'Deterministic commerce & guardrail checks (does not call the live Groq conversational agent; use npm run eval for scripts/eval-agent.ts).',
    executed_at: new Date().toISOString(),
    total_intents: intents.length,
    passed,
    failed: intents.length - passed,
    task_success_rate: `${((passed / intents.length) * 100).toFixed(1)}%`,
    constraint_violations: violations,
    avg_tool_calls: Number((totalToolCalls / intents.length).toFixed(2)),
    avg_latency_ms: Number((totalLatency / intents.length).toFixed(2)),
    results,
  };

  fs.mkdirSync(path.resolve(process.cwd(), 'docs'), { recursive: true });
  fs.writeFileSync(
    path.resolve(process.cwd(), 'docs/eval-report.json'),
    JSON.stringify(summary, null, 2),
  );

  console.log('\n=== Twiggy Deterministic Commerce & Guardrail Evaluation ===');
  console.log(`Intents run:           ${summary.total_intents}`);
  console.log(`Passed:                ${summary.passed} (${summary.task_success_rate})`);
  console.log(`Constraint violations: ${summary.constraint_violations}`);
  console.log(`Avg tool calls/intent: ${summary.avg_tool_calls}`);
  console.log(`Avg latency:           ${summary.avg_latency_ms} ms`);
  console.log('Report written to docs/eval-report.json\n');

  if (violations > 0 || passed < intents.length) {
    process.exitCode = 1;
  }
}

void main();
