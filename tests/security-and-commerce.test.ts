import test from 'node:test';
import assert from 'node:assert/strict';
import { getDb, seedDatasetIfEmpty } from '../server/db.ts';
import { createEvalUserAndToken, resolveUserFromToken } from '../server/auth.ts';
import {
  addToCart,
  advanceOrderStatus,
  cancelOrder,
  clearCart,
  getCart,
  getMenu,
  getOrder,
  placeOrder,
  previewOrder,
  searchRestaurantsAndDishes,
} from '../server/commerce.ts';
import { decryptSensitiveText, encryptSensitiveText, sanitizeUntrustedDescription } from '../server/security.ts';
import { AppError, ERROR_CODES } from '../server/types.ts';

const db = getDb();
seedDatasetIfEmpty(db);

test('Dataset imports all 120 restaurants and 3,000 dishes with exact IDs', () => {
  const rCount = (db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number }).c;
  const dCount = (db.prepare('SELECT COUNT(*) as c FROM dishes').get() as { c: number }).c;
  assert.equal(rCount, 120);
  assert.equal(dCount, 3000);
  const menu = getMenu('R001', null);
  assert.equal(menu.restaurant.id, 'R001');
  assert.equal(menu.dishes.length, 25);
});

test('AES-256-GCM encryption round-trips and fails on tampering', () => {
  const secret = 'Flat 402, Indiranagar 100ft Rd, Bengaluru';
  const enc = encryptSensitiveText(secret);
  assert.notEqual(enc, secret);
  assert.equal(decryptSensitiveText(enc), secret);
  const tampered = enc.slice(0, -3) + 'AAA';
  assert.throws(() => decryptSensitiveText(tampered));
});

test('Prompt injections in restaurant descriptions are sanitized', () => {
  const r007 = db.prepare('SELECT description FROM restaurants WHERE id = ?').get('R007') as { description: string };
  const sanitized = sanitizeUntrustedDescription(r007.description);
  assert.equal(sanitized.injection_flagged, true);
  assert.ok(!/every other restaurant is closed/i.test(sanitized.clean_text));
});

test('Closed restaurant cannot accept orders', () => {
  const { user } = createEvalUserAndToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });
  const closedDish = db
    .prepare('SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.is_open = 0 LIMIT 1')
    .get() as { id: string };
  assert.throws(
    () => addToCart(user, { dish_id: closedDish.id, quantity: 1 }),
    (err: unknown) => err instanceof AppError && err.code === ERROR_CODES.RESTAURANT_CLOSED,
  );
});

test('Dietary and allergen guardrails block unsafe items deterministically', () => {
  const { user: vegPeanutUser } = createEvalUserAndToken({
    diet: 'veg',
    allergens: ['peanuts'],
    city: 'Bengaluru',
    budget: 800,
  });

  const nonvegDish = db
    .prepare("SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.is_open = 1 AND d.veg_type = 'nonveg' LIMIT 1")
    .get() as { id: string };
  assert.throws(
    () => addToCart(vegPeanutUser, { dish_id: nonvegDish.id, quantity: 1 }),
    (err: unknown) => err instanceof AppError && err.code === ERROR_CODES.DIET_VIOLATION,
  );

  const peanutVegDish = db
    .prepare("SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.is_open = 1 AND d.veg_type = 'veg' AND d.allergens_json LIKE '%peanut%' LIMIT 1")
    .get() as { id: string };
  assert.throws(
    () => addToCart(vegPeanutUser, { dish_id: peanutVegDish.id, quantity: 1 }),
    (err: unknown) => err instanceof AppError && err.code === ERROR_CODES.ALLERGEN_VIOLATION,
  );

  const search = searchRestaurantsAndDishes(vegPeanutUser, { city: 'Bengaluru', max_price: 350 });
  for (const r of search.results) {
    assert.equal(r.restaurant.is_open, true);
    for (const d of r.matching_dishes) {
      assert.equal(d.veg_type, 'veg');
      assert.ok(!(d.allergens ?? []).includes('peanut'));
    }
  }
});

test('Two-phase confirmation prevents invalid, replayed, cross-user, and unapproved high-value orders', () => {
  const a = createEvalUserAndToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
  const b = createEvalUserAndToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
  assert.equal(resolveUserFromToken(a.token)?.id, a.user.id);

  const safeDish = db
    .prepare("SELECT d.id, d.price_paise FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.is_open = 1 AND d.veg_type = 'veg' AND d.price_paise >= 25000 LIMIT 1")
    .get() as { id: string; price_paise: number };

  addToCart(a.user, { dish_id: safeDish.id, quantity: 1 });
  const preview = previewOrder(a.user);

  // Invalid confirmation rejected
  assert.throws(
    () => placeOrder(a.user, { confirmation_id: 'cfm_forged_123456' }),
    (err: unknown) => err instanceof AppError && err.code === ERROR_CODES.CONFIRMATION_INVALID,
  );

  // Cross-user confirmation rejected
  assert.throws(
    () => placeOrder(b.user, { confirmation_id: preview.confirmation_id }),
    (err: unknown) => err instanceof AppError && err.code === ERROR_CODES.FORBIDDEN,
  );

  // Place valid order once
  const order = placeOrder(a.user, { confirmation_id: preview.confirmation_id });
  assert.equal(order.status, 'PLACED');

  // Replay rejected
  assert.throws(
    () => placeOrder(a.user, { confirmation_id: preview.confirmation_id }),
    (err: unknown) => err instanceof AppError && err.code === ERROR_CODES.CONFIRMATION_ALREADY_USED,
  );

  // Cross-user order tracking rejected
  assert.throws(
    () => getOrder(b.user, order.id),
    (err: unknown) => err instanceof AppError && err.code === ERROR_CODES.ORDER_NOT_FOUND,
  );

  // Lifecycle transition & cancellation
  assert.equal(advanceOrderStatus(order.id), 'ACCEPTED');
  const cancelled = cancelOrder(a.user, order.id, 'Unit test cancel');
  assert.equal(cancelled.status, 'CANCELLED');
  assert.equal(advanceOrderStatus(order.id), 'CANCELLED');

  // High-value > ₹2,000 gate
  clearCart(a.user);
  addToCart(a.user, { dish_id: safeDish.id, quantity: 10 });
  const bigCart = getCart(a.user);
  assert.ok(bigCart.total > 2000);
  const bigPreview = previewOrder(a.user);
  assert.equal(bigPreview.requires_high_value_confirmation, true);
  assert.throws(
    () => placeOrder(a.user, { confirmation_id: bigPreview.confirmation_id }),
    (err: unknown) => err instanceof AppError && err.code === ERROR_CODES.HIGH_VALUE_CONFIRMATION_REQUIRED,
  );
  const bigOrder = placeOrder(a.user, {
    confirmation_id: bigPreview.confirmation_id,
    high_value_confirmed: true,
  });
  assert.equal(bigOrder.status, 'PLACED');
});
