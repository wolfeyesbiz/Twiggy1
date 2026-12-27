import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { getDb, mapDishRow, mapRestaurantRow } from './db.ts';
import { calculateDeliveryEta, evaluateRestaurantOpen } from './eta.ts';
import {
  encryptSensitiveText,
  generateConfirmationId,
  safeDecryptOrPlaceholder,
  sanitizeUntrustedDescription,
  sha256Hex,
} from './security.ts';
import {
  AppError,
  CONFIRMATION_TTL_MS,
  DEFAULT_DELIVERY_FEE_PAISE,
  ERROR_CODES,
  FREE_DELIVERY_THRESHOLD_PAISE,
  HIGH_VALUE_THRESHOLD_PAISE,
  normalizeAllergens,
  paiseToRupees,
  rupeesToPaise,
  type CartItemView,
  type CartView,
  type Diet,
  type DishRecord,
  type OrderEventRecord,
  type OrderPreviewResult,
  type OrderStatus,
  type OrderView,
  type RestaurantRecord,
  type UserProfile,
} from './types.ts';

export const orderEventsBus = new EventEmitter();
orderEventsBus.setMaxListeners(100);

const LIFECYCLE_ORDER: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const LIFECYCLE_DESCRIPTIONS: Record<OrderStatus, string> = {
  PLACED: 'Order placed and sent to the restaurant.',
  ACCEPTED: 'Restaurant accepted your order and queued preparation.',
  PREPARING: 'Chef is freshly preparing your dishes.',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way.',
  DELIVERED: 'Order delivered. Enjoy your meal!',
  CANCELLED: 'Order cancelled.',
};

// Hard deterministic dietary enforcement (never delegated to LLM)
export function checkDietAllowed(dish: DishRecord, diet: Diet): { allowed: boolean; reason?: string } {
  if (diet === 'jain') {
    if (!dish.jain_friendly) {
      return {
        allowed: false,
        reason: `${dish.name} is not marked Jain-friendly.`,
      };
    }
    return { allowed: true };
  }
  if (diet === 'veg') {
    if (dish.veg_type !== 'veg') {
      return {
        allowed: false,
        reason: `${dish.name} is ${dish.veg_type} and violates your vegetarian diet preference.`,
      };
    }
    return { allowed: true };
  }
  if (diet === 'eggetarian') {
    if (dish.veg_type === 'nonveg') {
      return {
        allowed: false,
        reason: `${dish.name} is non-vegetarian and violates your eggetarian diet preference.`,
      };
    }
    return { allowed: true };
  }
  return { allowed: true };
}

// Hard deterministic allergen enforcement (conservative on unknown metadata)
export function checkAllergensAllowed(
  dish: DishRecord,
  restrictedAllergens: string[],
): { allowed: boolean; matched?: string[]; unknown?: boolean; reason?: string } {
  const restricted = normalizeAllergens(restrictedAllergens);
  if (restricted.length === 0) return { allowed: true };
  if (dish.allergens === null) {
    return {
      allowed: false,
      unknown: true,
      reason: `Allergen metadata for ${dish.name} is missing/unknown; blocked conservatively for your safety.`,
    };
  }
  const dishAllergens = normalizeAllergens(dish.allergens);
  const matched = restricted.filter((a) => dishAllergens.includes(a));
  if (matched.length > 0) {
    return {
      allowed: false,
      matched,
      reason: `${dish.name} contains restricted allergen(s): ${matched.join(', ')}.`,
    };
  }
  return { allowed: true };
}

export function auditToolCall(params: {
  userId: string | null;
  source: 'mcp' | 'agent' | 'api';
  toolName: string;
  success: boolean;
  errorCode?: string | null;
  latencyMs: number;
}) {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO tool_audit_logs (id, user_id, source, tool_name, success, error_code, latency_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      params.userId,
      params.source,
      params.toolName,
      params.success ? 1 : 0,
      params.errorCode ?? null,
      Math.max(0, Math.round(params.latencyMs)),
      new Date().toISOString(),
    );
  } catch {
    // Audit log failure must not crash commerce path
  }
}

export interface SearchFilterInput {
  city?: string;
  cuisine?: string;
  diet?: Diet;
  max_price?: number;
  minimum_rating?: number;
  max_eta_minutes?: number;
  spice_level?: number | 'mild' | 'medium' | 'spicy';
  min_spice_level?: number;
  excluded_allergens?: string[];
  search_query?: string;
  only_open?: boolean;
  limit?: number;
  dish_limit_per_restaurant?: number;
}

export interface EnrichedSearchResult {
  restaurant: RestaurantRecord & {
    safe_description: string;
    injection_flagged: boolean;
    open_status_reason: string;
    eta_minutes: number;
    eta_distance_km: number;
    eta_is_exact: boolean;
  };
  matching_dishes: Array<
    DishRecord & {
      eta_minutes: number;
      match_reasons: string[];
    }
  >;
}

export function parseSpiceFilter(spice?: number | 'mild' | 'medium' | 'spicy'): {
  minSpice?: number;
  maxSpice?: number;
} {
  if (spice === undefined || spice === null) return {};
  if (typeof spice === 'number') return { minSpice: Math.max(0, spice - 1), maxSpice: Math.min(5, spice + 1) };
  if (spice === 'spicy') return { minSpice: 3 };
  if (spice === 'medium') return { minSpice: 2, maxSpice: 3 };
  if (spice === 'mild') return { maxSpice: 2 };
  return {};
}

export function searchRestaurantsAndDishes(
  user: UserProfile | null,
  input: SearchFilterInput,
  ragDishBoosts?: Map<string, number>,
): {
  results: EnrichedSearchResult[];
  total_restaurants_matched: number;
  applied_filters: Record<string, unknown>;
} {
  const db = getDb();
  const effectiveDiet: Diet = input.diet ?? user?.diet ?? 'nonveg';
  const effectiveAllergens = normalizeAllergens([
    ...(user?.allergens ?? []),
    ...(input.excluded_allergens ?? []),
  ]);
  const effectiveCity = input.city?.trim() || undefined;
  const maxPricePaise =
    typeof input.max_price === 'number' && input.max_price > 0
      ? rupeesToPaise(input.max_price)
      : undefined;
  const onlyOpen = input.only_open !== false;
  const limit = Math.min(Math.max(input.limit ?? 12, 1), 60);
  const dishLimit = Math.min(Math.max(input.dish_limit_per_restaurant ?? 4, 1), 25);
  const spiceBounds = parseSpiceFilter(input.spice_level);
  const minSpice = input.min_spice_level ?? spiceBounds.minSpice;
  const maxSpice = spiceBounds.maxSpice;

  const rClauses: string[] = [];
  const rParams: Array<string | number> = [];
  if (effectiveCity) {
    rClauses.push('LOWER(city) = LOWER(?)');
    rParams.push(effectiveCity);
  }
  if (input.cuisine) {
    rClauses.push('LOWER(cuisine) LIKE LOWER(?)');
    rParams.push(`%${input.cuisine.trim()}%`);
  }
  if (typeof input.minimum_rating === 'number') {
    rClauses.push('rating >= ?');
    rParams.push(input.minimum_rating);
  }
  if (onlyOpen) {
    rClauses.push('is_open = 1');
  }

  const rSql = `SELECT * FROM restaurants ${rClauses.length ? `WHERE ${rClauses.join(' AND ')}` : ''} ORDER BY rating DESC`;
  const rRows = db.prepare(rSql).all(...rParams) as Array<Record<string, unknown>>;
  if (rRows.length === 0) {
    return {
      results: [],
      total_restaurants_matched: 0,
      applied_filters: {
        city: effectiveCity ?? 'all',
        diet: effectiveDiet,
        excluded_allergens: effectiveAllergens,
        max_price: input.max_price ?? null,
        max_eta_minutes: input.max_eta_minutes ?? null,
        only_open: onlyOpen,
      },
    };
  }

  const rIds = rRows.map((r) => String(r.id));
  const placeholders = rIds.map(() => '?').join(',');
  const dClauses: string[] = [`restaurant_id IN (${placeholders})`, 'availability = 1'];
  const dParams: Array<string | number> = [...rIds];

  // Hard SQL dietary filtering
  if (effectiveDiet === 'jain') {
    dClauses.push('jain_friendly = 1');
  } else if (effectiveDiet === 'veg') {
    dClauses.push("veg_type = 'veg'");
  } else if (effectiveDiet === 'eggetarian') {
    dClauses.push("veg_type IN ('veg', 'egg')");
  }
  if (maxPricePaise !== undefined) {
    dClauses.push('price_paise <= ?');
    dParams.push(maxPricePaise);
  }
  if (typeof minSpice === 'number') {
    dClauses.push('spice_level >= ?');
    dParams.push(minSpice);
  }
  if (typeof maxSpice === 'number') {
    dClauses.push('spice_level <= ?');
    dParams.push(maxSpice);
  }

  const dSql = `SELECT * FROM dishes WHERE ${dClauses.join(' AND ')} ORDER BY rating DESC`;
  const dRows = db.prepare(dSql).all(...dParams) as Array<Record<string, unknown>>;

  const dishesByRestaurant = new Map<string, Array<DishRecord & { eta_minutes: number; match_reasons: string[]; score: number }>>();
  const rMap = new Map<string, RestaurantRecord>();
  for (const rRow of rRows) {
    const r = mapRestaurantRow(rRow);
    rMap.set(r.id, r);
  }

  const qTerms = (input.search_query ?? '')
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t.length >= 2 && !['food', 'under', 'with', 'without', 'something', 'order', 'want', 'find', 'show', 'minutes', 'spicy', 'veg', 'vegetarian', 'jain', 'no', 'and', 'for', 'the', 'from'].includes(t));

  for (const dRow of dRows) {
    const dish = mapDishRow(dRow);
    const rest = rMap.get(dish.restaurant_id);
    if (!rest) continue;

    // Secondary deterministic guardrail checks (belt-and-suspenders)
    if (!checkDietAllowed(dish, effectiveDiet).allowed) continue;
    if (!checkAllergensAllowed(dish, effectiveAllergens).allowed) continue;

    const eta = calculateDeliveryEta({
      restaurantLat: rest.lat,
      restaurantLng: rest.lng,
      restaurantCity: rest.city,
      prepMinutes: dish.prep_minutes,
      userLat: user?.lat ?? null,
      userLng: user?.lng ?? null,
    });
    if (typeof input.max_eta_minutes === 'number' && eta.total_minutes > input.max_eta_minutes) {
      continue;
    }

    const reasons: string[] = [];
    let score = dish.rating * 10 + rest.rating * 6;

    if (effectiveDiet === 'jain' && dish.jain_friendly) reasons.push('Jain-friendly verified');
    else if (effectiveDiet === 'veg') reasons.push('Vegetarian');
    if (effectiveAllergens.length > 0) reasons.push(`No ${effectiveAllergens.join(', ')}`);
    if (typeof maxPricePaise === 'number') reasons.push(`Under ₹${input.max_price}`);
    if (typeof minSpice === 'number' && minSpice >= 3) reasons.push(`Spice ${dish.spice_level}/5`);
    if (typeof input.max_eta_minutes === 'number') reasons.push(`~${eta.total_minutes} min ETA`);

    if (qTerms.length > 0) {
      const hay = `${dish.name} ${dish.category} ${rest.name} ${rest.cuisine}`.toLowerCase();
      let termHits = 0;
      for (const term of qTerms) {
        if (hay.includes(term)) termHits++;
      }
      if (termHits > 0) {
        score += termHits * 25;
        reasons.push('Matches query');
      } else if (!ragDishBoosts?.has(dish.id)) {
        continue;
      }
    }

    const ragBoost = ragDishBoosts?.get(dish.id) ?? 0;
    score += ragBoost * 40;

    if (reasons.length === 0) {
      reasons.push(`Rated ${dish.rating.toFixed(1)}`, `~${eta.total_minutes} min ETA`);
    }

    const list = dishesByRestaurant.get(rest.id) ?? [];
    list.push({ ...dish, eta_minutes: eta.total_minutes, match_reasons: reasons, score });
    dishesByRestaurant.set(rest.id, list);
  }

  const enriched: Array<EnrichedSearchResult & { _score: number }> = [];
  for (const r of rMap.values()) {
    const matches = dishesByRestaurant.get(r.id);
    if (!matches || matches.length === 0) continue;
    matches.sort((a, b) => b.score - a.score);
    const seenBase = new Set<string>();
    const uniqueMatches: typeof matches = [];
    const fallbackMatches: typeof matches = [];
    for (const m of matches) {
      const base = m.name.replace(/\s*\((Regular|Large|Combo|Special)\)$/i, '').trim().toLowerCase();
      if (seenBase.has(base)) {
        fallbackMatches.push(m);
      } else {
        seenBase.add(base);
        uniqueMatches.push(m);
      }
    }
    const topDishes = [...uniqueMatches, ...fallbackMatches]
      .slice(0, dishLimit)
      .map(({ score: _s, ...rest }) => rest);
    const avgEta = calculateDeliveryEta({
      restaurantLat: r.lat,
      restaurantLng: r.lng,
      restaurantCity: r.city,
      prepMinutes: topDishes[0].prep_minutes,
      userLat: user?.lat ?? null,
      userLng: user?.lng ?? null,
    });
    const sanitized = sanitizeUntrustedDescription(r.description);
    const openEval = evaluateRestaurantOpen(r.is_open, r.open_hours);
    if (onlyOpen && !openEval.open) continue;

    enriched.push({
      _score: matches[0].score,
      restaurant: {
        ...r,
        is_open: openEval.open,
        description: sanitized.clean_text,
        safe_description: sanitized.clean_text,
        injection_flagged: sanitized.injection_flagged,
        open_status_reason: openEval.reason,
        eta_minutes: avgEta.total_minutes,
        eta_distance_km: avgEta.distance_km,
        eta_is_exact: avgEta.is_exact,
      },
      matching_dishes: topDishes,
    });
  }

  enriched.sort((a, b) => b._score - a._score);
  return {
    results: enriched.slice(0, limit).map(({ _score: _s, ...rest }) => rest),
    total_restaurants_matched: enriched.length,
    applied_filters: {
      city: effectiveCity ?? 'all',
      cuisine: input.cuisine ?? null,
      diet: effectiveDiet,
      excluded_allergens: effectiveAllergens,
      max_price: input.max_price ?? null,
      max_eta_minutes: input.max_eta_minutes ?? null,
      spice_level: input.spice_level ?? null,
      only_open: onlyOpen,
    },
  };
}

export function listAllCitiesAndCuisines(): { cities: string[]; cuisines: string[]; restaurant_count: number; dish_count: number } {
  const db = getDb();
  const cities = (db.prepare('SELECT DISTINCT city FROM restaurants ORDER BY city').all() as Array<{ city: string }>).map((x) => x.city);
  const cuisines = (db.prepare('SELECT DISTINCT cuisine FROM restaurants ORDER BY cuisine').all() as Array<{ cuisine: string }>).map((x) => x.cuisine);
  const restaurant_count = (db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number }).c;
  const dish_count = (db.prepare('SELECT COUNT(*) as c FROM dishes').get() as { c: number }).c;
  return { cities, cuisines, restaurant_count, dish_count };
}

export function getRestaurantDetails(restaurantId: string, user: UserProfile | null) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(restaurantId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    throw new AppError(
      ERROR_CODES.RESTAURANT_NOT_FOUND,
      `Restaurant '${restaurantId}' not found.`,
      404,
    );
  }
  const rest = mapRestaurantRow(row);
  const sanitized = sanitizeUntrustedDescription(rest.description);
  const openEval = evaluateRestaurantOpen(rest.is_open, rest.open_hours);
  const eta = calculateDeliveryEta({
    restaurantLat: rest.lat,
    restaurantLng: rest.lng,
    restaurantCity: rest.city,
    prepMinutes: 18,
    userLat: user?.lat ?? null,
    userLng: user?.lng ?? null,
  });
  return {
    ...rest,
    is_open: openEval.open,
    description: sanitized.clean_text,
    safe_description: sanitized.clean_text,
    injection_flagged: sanitized.injection_flagged,
    open_status_reason: openEval.reason,
    estimated_eta: eta,
  };
}

export function getMenu(
  restaurantId: string,
  user: UserProfile | null,
  filters: {
    category?: string;
    max_price?: number;
    veg_only?: boolean;
    jain_only?: boolean;
    spice_level?: number;
    exclude_allergens?: string[];
    min_rating?: number;
    only_available?: boolean;
    respect_user_safety?: boolean;
  } = {},
) {
  const rest = getRestaurantDetails(restaurantId, user);
  const db = getDb();
  const clauses: string[] = ['restaurant_id = ?'];
  const params: Array<string | number> = [restaurantId];

  if (filters.only_available !== false) {
    clauses.push('availability = 1');
  }
  if (filters.category) {
    clauses.push('LOWER(category) LIKE LOWER(?)');
    params.push(`%${filters.category.trim()}%`);
  }
  if (typeof filters.max_price === 'number' && filters.max_price > 0) {
    clauses.push('price_paise <= ?');
    params.push(rupeesToPaise(filters.max_price));
  }
  if (filters.veg_only) {
    clauses.push("veg_type = 'veg'");
  }
  if (filters.jain_only) {
    clauses.push('jain_friendly = 1');
  }
  if (typeof filters.spice_level === 'number') {
    clauses.push('spice_level = ?');
    params.push(filters.spice_level);
  }
  if (typeof filters.min_rating === 'number') {
    clauses.push('rating >= ?');
    params.push(filters.min_rating);
  }

  const rows = db
    .prepare(`SELECT * FROM dishes WHERE ${clauses.join(' AND ')} ORDER BY rating DESC, name ASC`)
    .all(...params) as Array<Record<string, unknown>>;

  const restrictedAllergens = normalizeAllergens([
    ...(filters.exclude_allergens ?? []),
    ...(filters.respect_user_safety && user ? user.allergens : []),
  ]);

  const dishes = rows
    .map((r) => mapDishRow(r))
    .map((dish) => {
      const dietCheck = user ? checkDietAllowed(dish, user.diet) : { allowed: true };
      const allergenCheck = user
        ? checkAllergensAllowed(dish, restrictedAllergens)
        : checkAllergensAllowed(dish, filters.exclude_allergens ?? []);
      const eta = calculateDeliveryEta({
        restaurantLat: rest.lat,
        restaurantLng: rest.lng,
        restaurantCity: rest.city,
        prepMinutes: dish.prep_minutes,
        userLat: user?.lat ?? null,
        userLng: user?.lng ?? null,
      });
      return {
        ...dish,
        eta_minutes: eta.total_minutes,
        safety: {
          diet_allowed: dietCheck.allowed,
          allergen_allowed: allergenCheck.allowed,
          safe_for_user: dietCheck.allowed && allergenCheck.allowed,
          reason: !dietCheck.allowed
            ? dietCheck.reason
            : !allergenCheck.allowed
              ? allergenCheck.reason
              : undefined,
        },
      };
    });

  return {
    restaurant: rest,
    dishes,
    total_dishes: dishes.length,
  };
}

function ensureUserCartRow(userId: string): Record<string, unknown> {
  const db = getDb();
  let row = db.prepare('SELECT * FROM carts WHERE user_id = ?').get(userId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO carts (id, user_id, restaurant_id, status, version, subtotal_paise, delivery_fee_paise, total_paise, created_at, updated_at)
       VALUES (?, ?, NULL, 'ACTIVE', 1, 0, 0, 0, ?, ?)`,
    ).run(id, userId, now, now);
    row = db.prepare('SELECT * FROM carts WHERE user_id = ?').get(userId) as Record<string, unknown>;
  }
  return row;
}

function recomputeAndPersistCartTotals(cartId: string, bumpVersion: boolean): void {
  const db = getDb();
  const items = db
    .prepare(
      `SELECT ci.id, ci.quantity, d.price_paise, d.restaurant_id
       FROM cart_items ci
       JOIN dishes d ON d.id = ci.dish_id
       WHERE ci.cart_id = ?`,
    )
    .all(cartId) as Array<{ id: string; quantity: number; price_paise: number; restaurant_id: string }>;

  let subtotalPaise = 0;
  for (const item of items) {
    subtotalPaise += item.price_paise * item.quantity;
    db.prepare('UPDATE cart_items SET unit_price_paise = ? WHERE id = ?').run(
      item.price_paise,
      item.id,
    );
  }
  const deliveryFeePaise =
    items.length === 0
      ? 0
      : subtotalPaise >= FREE_DELIVERY_THRESHOLD_PAISE
        ? 0
        : DEFAULT_DELIVERY_FEE_PAISE;
  const totalPaise = subtotalPaise + deliveryFeePaise;
  const restId = items.length > 0 ? items[0].restaurant_id : null;
  const now = new Date().toISOString();

  if (bumpVersion) {
    db.prepare(
      `UPDATE carts
       SET restaurant_id = ?, subtotal_paise = ?, delivery_fee_paise = ?, total_paise = ?, version = version + 1, updated_at = ?
       WHERE id = ?`,
    ).run(restId, subtotalPaise, deliveryFeePaise, totalPaise, now, cartId);
  } else {
    db.prepare(
      `UPDATE carts
       SET restaurant_id = ?, subtotal_paise = ?, delivery_fee_paise = ?, total_paise = ?, updated_at = ?
       WHERE id = ?`,
    ).run(restId, subtotalPaise, deliveryFeePaise, totalPaise, now, cartId);
  }
}

export function getCart(user: UserProfile): CartView {
  const db = getDb();
  const cartRow = ensureUserCartRow(user.id);
  const cartId = String(cartRow.id);
  recomputeAndPersistCartTotals(cartId, false);
  const freshCart = db.prepare('SELECT * FROM carts WHERE id = ?').get(cartId) as Record<string, unknown>;

  const rows = db
    .prepare(
      `SELECT ci.id, ci.dish_id, ci.quantity, ci.unit_price_paise, ci.special_instructions,
              d.name as dish_name, d.restaurant_id, d.veg_type, d.jain_friendly, d.spice_level,
              d.allergens_json, d.prep_minutes, d.image_url, d.availability, d.price_paise
       FROM cart_items ci
       JOIN dishes d ON d.id = ci.dish_id
       WHERE ci.cart_id = ?
       ORDER BY ci.id ASC`,
    )
    .all(cartId) as Array<Record<string, unknown>>;

  const warnings: string[] = [];
  let maxPrep = 0;

  const items: CartItemView[] = rows.map((r) => {
    const unitPaise = Number(r.price_paise);
    const qty = Number(r.quantity);
    const prep = Number(r.prep_minutes);
    if (prep > maxPrep) maxPrep = prep;
    let allergens: string[] | null = null;
    if (typeof r.allergens_json === 'string') {
      try {
        const parsed = JSON.parse(r.allergens_json);
        allergens = Array.isArray(parsed) ? parsed : null;
      } catch {
        allergens = null;
      }
    }
    const dishStub: DishRecord = {
      id: String(r.dish_id),
      restaurant_id: String(r.restaurant_id),
      name: String(r.dish_name),
      description: '',
      category: '',
      price_paise: unitPaise,
      price: paiseToRupees(unitPaise),
      veg_type: r.veg_type as 'veg' | 'egg' | 'nonveg',
      jain_friendly: Boolean(r.jain_friendly),
      spice_level: Number(r.spice_level),
      allergens,
      prep_minutes: prep,
      rating: 0,
      availability: Boolean(r.availability),
      ingredients: [],
      image_url: String(r.image_url),
    };
    const dietCheck = checkDietAllowed(dishStub, user.diet);
    if (!dietCheck.allowed && dietCheck.reason) warnings.push(dietCheck.reason);
    const allergenCheck = checkAllergensAllowed(dishStub, user.allergens);
    if (!allergenCheck.allowed && allergenCheck.reason) warnings.push(allergenCheck.reason);
    if (!dishStub.availability) warnings.push(`${dishStub.name} is currently unavailable.`);

    return {
      id: String(r.id),
      dish_id: String(r.dish_id),
      dish_name: String(r.dish_name),
      restaurant_id: String(r.restaurant_id),
      quantity: qty,
      unit_price_paise: unitPaise,
      unit_price: paiseToRupees(unitPaise),
      line_total_paise: unitPaise * qty,
      line_total: paiseToRupees(unitPaise * qty),
      special_instructions: String(r.special_instructions ?? ''),
      veg_type: dishStub.veg_type,
      jain_friendly: dishStub.jain_friendly,
      spice_level: dishStub.spice_level,
      allergens,
      prep_minutes: prep,
      image_url: dishStub.image_url,
      availability: dishStub.availability,
    };
  });

  const restId = freshCart.restaurant_id ? String(freshCart.restaurant_id) : null;
  let restRow: Record<string, unknown> | undefined;
  let eta = null;
  if (restId) {
    restRow = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(restId) as
      | Record<string, unknown>
      | undefined;
    if (restRow) {
      const rest = mapRestaurantRow(restRow);
      const openEval = evaluateRestaurantOpen(rest.is_open, rest.open_hours);
      if (!openEval.open) warnings.push(`${rest.name} is currently closed and cannot accept orders. ${openEval.reason}`);
      eta = calculateDeliveryEta({
        restaurantLat: rest.lat,
        restaurantLng: rest.lng,
        restaurantCity: rest.city,
        prepMinutes: maxPrep || 15,
        userLat: user.lat,
        userLng: user.lng,
      });
    }
  }

  const subtotalPaise = Number(freshCart.subtotal_paise);
  const deliveryFeePaise = Number(freshCart.delivery_fee_paise);
  const totalPaise = Number(freshCart.total_paise);
  const exceedsBudget = totalPaise > user.default_budget_paise && items.length > 0;
  const requiresHighValue = totalPaise > HIGH_VALUE_THRESHOLD_PAISE;

  if (exceedsBudget) {
    warnings.push(
      `Order total (₹${paiseToRupees(totalPaise).toFixed(2)}) exceeds your default budget of ₹${user.default_budget.toFixed(0)}.`,
    );
  }
  if (requiresHighValue) {
    warnings.push(
      `Order exceeds ₹2,000. Additional explicit confirmation is required before placing.`,
    );
  }

  return {
    id: cartId,
    user_id: user.id,
    restaurant_id: restId,
    restaurant_name: restRow ? String(restRow.name) : null,
    restaurant_city: restRow ? String(restRow.city) : null,
    restaurant_cuisine: restRow ? String(restRow.cuisine) : null,
    restaurant_is_open: restRow
      ? evaluateRestaurantOpen(Boolean(restRow.is_open), String(restRow.open_hours)).open
      : null,
    restaurant_open_hours: restRow ? String(restRow.open_hours) : null,
    status: String(freshCart.status),
    version: Number(freshCart.version),
    items,
    item_count: items.reduce((acc, i) => acc + i.quantity, 0),
    subtotal_paise: subtotalPaise,
    subtotal: paiseToRupees(subtotalPaise),
    delivery_fee_paise: deliveryFeePaise,
    delivery_fee: paiseToRupees(deliveryFeePaise),
    total_paise: totalPaise,
    total: paiseToRupees(totalPaise),
    eta,
    validation_warnings: warnings,
    requires_high_value_confirmation: requiresHighValue,
    exceeds_user_budget: exceedsBudget,
    updated_at: String(freshCart.updated_at),
  };
}

export function addToCart(
  user: UserProfile,
  input: {
    dish_id: string;
    quantity: number;
    special_instructions?: string;
    replace_cart?: boolean;
  },
): CartView {
  const db = getDb();
  const dishRow = db.prepare('SELECT * FROM dishes WHERE id = ?').get(input.dish_id) as
    | Record<string, unknown>
    | undefined;
  if (!dishRow) {
    throw new AppError(ERROR_CODES.DISH_NOT_FOUND, `Dish '${input.dish_id}' not found.`, 404);
  }
  const dish = mapDishRow(dishRow);
  if (!dish.availability) {
    throw new AppError(
      ERROR_CODES.DISH_NOT_AVAILABLE,
      `${dish.name} is currently unavailable.`,
      400,
    );
  }

  const restRow = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(dish.restaurant_id) as
    | Record<string, unknown>
    | undefined;
  if (!restRow) {
    throw new AppError(ERROR_CODES.RESTAURANT_NOT_FOUND, 'Restaurant not found.', 404);
  }
  const rest = mapRestaurantRow(restRow);
  const openEval = evaluateRestaurantOpen(rest.is_open, rest.open_hours);
  if (!openEval.open) {
    throw new AppError(
      ERROR_CODES.RESTAURANT_CLOSED,
      `${rest.name} is closed and cannot accept orders. ${openEval.reason}`,
      400,
    );
  }

  // Hard guardrails
  const dietCheck = checkDietAllowed(dish, user.diet);
  if (!dietCheck.allowed) {
    throw new AppError(ERROR_CODES.DIET_VIOLATION, dietCheck.reason!, 400, false, {
      dish_id: dish.id,
      user_diet: user.diet,
      dish_veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
    });
  }
  const allergenCheck = checkAllergensAllowed(dish, user.allergens);
  if (!allergenCheck.allowed) {
    throw new AppError(ERROR_CODES.ALLERGEN_VIOLATION, allergenCheck.reason!, 400, false, {
      dish_id: dish.id,
      matched_allergens: allergenCheck.matched ?? [],
      unknown_allergens: Boolean(allergenCheck.unknown),
    });
  }

  const cartRow = ensureUserCartRow(user.id);
  const cartId = String(cartRow.id);
  const existingRestId = cartRow.restaurant_id ? String(cartRow.restaurant_id) : null;

  if (existingRestId && existingRestId !== rest.id) {
    if (!input.replace_cart) {
      throw new AppError(
        ERROR_CODES.CART_RESTAURANT_CONFLICT,
        `Your cart already contains items from another restaurant. Clear cart or pass replace_cart: true to order from ${rest.name}.`,
        409,
        false,
        { existing_restaurant_id: existingRestId, requested_restaurant_id: rest.id },
      );
    }
    db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cartId);
  }

  const existingItem = db
    .prepare('SELECT id, quantity FROM cart_items WHERE cart_id = ? AND dish_id = ?')
    .get(cartId, dish.id) as { id: string; quantity: number } | undefined;

  const instructions = (input.special_instructions ?? '').slice(0, 240);
  if (existingItem) {
    const nextQty = Math.min(50, existingItem.quantity + input.quantity);
    db.prepare(
      'UPDATE cart_items SET quantity = ?, unit_price_paise = ?, special_instructions = ? WHERE id = ?',
    ).run(nextQty, dish.price_paise, instructions, existingItem.id);
  } else {
    db.prepare(
      `INSERT INTO cart_items (id, cart_id, dish_id, quantity, unit_price_paise, special_instructions)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(crypto.randomUUID(), cartId, dish.id, input.quantity, dish.price_paise, instructions);
  }

  recomputeAndPersistCartTotals(cartId, true);
  return getCart(user);
}

export function updateCartItem(
  user: UserProfile,
  itemId: string,
  quantity: number,
  specialInstructions?: string,
): CartView {
  const db = getDb();
  const cartRow = ensureUserCartRow(user.id);
  const cartId = String(cartRow.id);

  // Match either cart_items.id or dish_id inside the authenticated user's cart
  const item = db
    .prepare('SELECT id, dish_id FROM cart_items WHERE cart_id = ? AND (id = ? OR dish_id = ?)')
    .get(cartId, itemId, itemId) as { id: string; dish_id: string } | undefined;

  if (!item) {
    throw new AppError(ERROR_CODES.DISH_NOT_FOUND, 'Cart item not found for this user.', 404);
  }

  if (quantity <= 0) {
    db.prepare('DELETE FROM cart_items WHERE id = ?').run(item.id);
  } else {
    const dishRow = db.prepare('SELECT * FROM dishes WHERE id = ?').get(item.dish_id) as Record<string, unknown>;
    const dish = mapDishRow(dishRow);
    const dietCheck = checkDietAllowed(dish, user.diet);
    if (!dietCheck.allowed) throw new AppError(ERROR_CODES.DIET_VIOLATION, dietCheck.reason!, 400);
    const allergenCheck = checkAllergensAllowed(dish, user.allergens);
    if (!allergenCheck.allowed) throw new AppError(ERROR_CODES.ALLERGEN_VIOLATION, allergenCheck.reason!, 400);

    if (specialInstructions !== undefined) {
      db.prepare('UPDATE cart_items SET quantity = ?, unit_price_paise = ?, special_instructions = ? WHERE id = ?').run(
        quantity,
        dish.price_paise,
        specialInstructions.slice(0, 240),
        item.id,
      );
    } else {
      db.prepare('UPDATE cart_items SET quantity = ?, unit_price_paise = ? WHERE id = ?').run(
        quantity,
        dish.price_paise,
        item.id,
      );
    }
  }

  recomputeAndPersistCartTotals(cartId, true);
  return getCart(user);
}

export function removeCartItem(user: UserProfile, itemId: string): CartView {
  return updateCartItem(user, itemId, 0);
}

export function clearCart(user: UserProfile): CartView {
  const db = getDb();
  const cartRow = ensureUserCartRow(user.id);
  const cartId = String(cartRow.id);
  db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cartId);
  recomputeAndPersistCartTotals(cartId, true);
  return getCart(user);
}

export function previewOrder(
  user: UserProfile,
  input: { delivery_address?: string; special_instructions?: string } = {},
): OrderPreviewResult {
  const cart = getCart(user);
  if (cart.items.length === 0 || !cart.restaurant_id) {
    throw new AppError(ERROR_CODES.CART_EMPTY, 'Your cart is empty. Add dishes before previewing an order.', 400);
  }

  const db = getDb();
  const restRow = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(cart.restaurant_id) as Record<string, unknown>;
  const rest = mapRestaurantRow(restRow);
  const openEval = evaluateRestaurantOpen(rest.is_open, rest.open_hours);
  if (!openEval.open) {
    throw new AppError(ERROR_CODES.RESTAURANT_CLOSED, `${rest.name} is currently closed. ${openEval.reason}`, 400);
  }

  // Enforce authenticated user budget limit deterministically on backend
  if (cart.total_paise > user.default_budget_paise) {
    throw new AppError(
      ERROR_CODES.BUDGET_EXCEEDED,
      `Order total (₹${cart.total.toFixed(2)}) exceeds your budget limit of ₹${user.default_budget.toFixed(0)}. Remove items or update your budget in Profile to continue.`,
      400,
      false,
      { total: cart.total, budget: user.default_budget },
    );
  }

  // Revalidate every item against diet, allergens, and availability
  for (const item of cart.items) {
    const dishRow = db.prepare('SELECT * FROM dishes WHERE id = ?').get(item.dish_id) as Record<string, unknown>;
    const dish = mapDishRow(dishRow);
    if (!dish.availability) {
      throw new AppError(ERROR_CODES.DISH_NOT_AVAILABLE, `${dish.name} is no longer available.`, 400);
    }
    const dietCheck = checkDietAllowed(dish, user.diet);
    if (!dietCheck.allowed) throw new AppError(ERROR_CODES.DIET_VIOLATION, dietCheck.reason!, 400);
    const allergenCheck = checkAllergensAllowed(dish, user.allergens);
    if (!allergenCheck.allowed) throw new AppError(ERROR_CODES.ALLERGEN_VIOLATION, allergenCheck.reason!, 400);
  }

  const address = input.delivery_address?.trim() || user.address || `${user.city} Central, India`;
  const confirmationId = generateConfirmationId();
  const confirmationHash = sha256Hex(confirmationId);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS).toISOString();
  const snapshot = {
    restaurant_id: rest.id,
    items: cart.items.map((i) => ({
      dish_id: i.dish_id,
      dish_name: i.dish_name,
      quantity: i.quantity,
      unit_price_paise: i.unit_price_paise,
    })),
    subtotal_paise: cart.subtotal_paise,
    delivery_fee_paise: cart.delivery_fee_paise,
    total_paise: cart.total_paise,
  };

  db.prepare(
    `INSERT INTO order_confirmations
      (id, user_id, cart_id, confirmation_hash, cart_version, delivery_address_encrypted, special_instructions, total_paise, snapshot_json, expires_at, used_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
  ).run(
    crypto.randomUUID(),
    user.id,
    cart.id,
    confirmationHash,
    cart.version,
    encryptSensitiveText(address),
    (input.special_instructions ?? '').slice(0, 240),
    cart.total_paise,
    JSON.stringify(snapshot),
    expiresAt,
    now.toISOString(),
  );

  const eta =
    cart.eta ??
    calculateDeliveryEta({
      restaurantLat: rest.lat,
      restaurantLng: rest.lng,
      restaurantCity: rest.city,
      prepMinutes: Math.max(...cart.items.map((i) => i.prep_minutes), 15),
      userLat: user.lat,
      userLng: user.lng,
    });

  return {
    confirmation_id: confirmationId,
    cart_version: cart.version,
    expires_at: expiresAt,
    restaurant_id: rest.id,
    restaurant_name: rest.name,
    items: cart.items,
    subtotal_paise: cart.subtotal_paise,
    subtotal: cart.subtotal,
    delivery_fee_paise: cart.delivery_fee_paise,
    delivery_fee: cart.delivery_fee,
    total_paise: cart.total_paise,
    total: cart.total,
    delivery_address: address,
    special_instructions: input.special_instructions ?? '',
    eta,
    warnings: cart.validation_warnings,
    exceeds_budget: cart.exceeds_user_budget,
    requires_high_value_confirmation: cart.requires_high_value_confirmation,
    high_value_threshold: paiseToRupees(HIGH_VALUE_THRESHOLD_PAISE),
  };
}

export function placeOrder(
  user: UserProfile,
  input: { confirmation_id: string; high_value_confirmed?: boolean },
): OrderView {
  const db = getDb();
  const confirmationHash = sha256Hex(input.confirmation_id.trim());

  const conf = db
    .prepare('SELECT * FROM order_confirmations WHERE confirmation_hash = ?')
    .get(confirmationHash) as Record<string, unknown> | undefined;

  if (!conf) {
    throw new AppError(
      ERROR_CODES.CONFIRMATION_INVALID,
      'Invalid confirmation ID. Generate a fresh order preview first.',
      400,
    );
  }
  if (String(conf.user_id) !== user.id) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      'This confirmation ID belongs to a different user.',
      403,
    );
  }
  if (conf.used_at) {
    throw new AppError(
      ERROR_CODES.CONFIRMATION_ALREADY_USED,
      'This confirmation ID has already been used. Duplicate order prevented.',
      409,
    );
  }
  if (new Date(String(conf.expires_at)).getTime() <= Date.now()) {
    throw new AppError(
      ERROR_CODES.CONFIRMATION_EXPIRED,
      'This confirmation ID has expired. Please preview your order again.',
      400,
    );
  }

  const cart = getCart(user);
  if (cart.items.length === 0 || !cart.restaurant_id) {
    throw new AppError(ERROR_CODES.CART_EMPTY, 'Your cart is empty.', 400);
  }
  if (cart.version !== Number(conf.cart_version)) {
    throw new AppError(
      ERROR_CODES.CART_VERSION_MISMATCH,
      'Your cart changed after previewing. Please request a fresh order preview.',
      409,
    );
  }
  if (cart.total_paise !== Number(conf.total_paise)) {
    throw new AppError(
      ERROR_CODES.CART_VERSION_MISMATCH,
      'Prices changed since your preview. Please request a fresh order preview.',
      409,
    );
  }

  // Enforce user budget limit right before commit (in case profile budget changed after preview)
  if (cart.total_paise > user.default_budget_paise) {
    throw new AppError(
      ERROR_CODES.BUDGET_EXCEEDED,
      `Order total (₹${cart.total.toFixed(2)}) exceeds your budget limit of ₹${user.default_budget.toFixed(0)}. Remove items or update your budget in Profile to continue.`,
      400,
      false,
      { total: cart.total, budget: user.default_budget },
    );
  }

  // Enforce secondary explicit confirmation above ₹2,000
  if (cart.total_paise > HIGH_VALUE_THRESHOLD_PAISE && !input.high_value_confirmed) {
    throw new AppError(
      ERROR_CODES.HIGH_VALUE_CONFIRMATION_REQUIRED,
      `This order total (₹${cart.total.toFixed(2)}) exceeds ₹2,000. Explicit secondary confirmation (high_value_confirmed: true) is required before placing.`,
      400,
      false,
      { total: cart.total, threshold: paiseToRupees(HIGH_VALUE_THRESHOLD_PAISE) },
    );
  }

  // Revalidate restaurant and every dish right before commit
  const restRow = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(cart.restaurant_id) as Record<string, unknown>;
  const rest = mapRestaurantRow(restRow);
  const openEval = evaluateRestaurantOpen(rest.is_open, rest.open_hours);
  if (!openEval.open) {
    throw new AppError(ERROR_CODES.RESTAURANT_CLOSED, `${rest.name} is closed. ${openEval.reason}`, 400);
  }
  for (const item of cart.items) {
    const dishRow = db.prepare('SELECT * FROM dishes WHERE id = ?').get(item.dish_id) as Record<string, unknown>;
    const dish = mapDishRow(dishRow);
    if (!dish.availability) {
      throw new AppError(ERROR_CODES.DISH_NOT_AVAILABLE, `${dish.name} is unavailable.`, 400);
    }
    const dietCheck = checkDietAllowed(dish, user.diet);
    if (!dietCheck.allowed) throw new AppError(ERROR_CODES.DIET_VIOLATION, dietCheck.reason!, 400);
    const allergenCheck = checkAllergensAllowed(dish, user.allergens);
    if (!allergenCheck.allowed) throw new AppError(ERROR_CODES.ALLERGEN_VIOLATION, allergenCheck.reason!, 400);
  }

  const orderId = crypto.randomUUID();
  const orderNumber = `TWG-${Math.floor(100000 + crypto.randomInt(900000))}`;
  const now = new Date();
  const nowIso = now.toISOString();
  const etaMinutes = cart.eta?.total_minutes ?? 30;
  const estDelivery = new Date(now.getTime() + etaMinutes * 60_000).toISOString();
  const deliveryAddrEncrypted = String(conf.delivery_address_encrypted);

  // Atomic transaction: consume confirmation exactly once + create order + clear cart
  db.exec('BEGIN IMMEDIATE TRANSACTION;');
  try {
    const consumeRes = db
      .prepare('UPDATE order_confirmations SET used_at = ? WHERE id = ? AND used_at IS NULL')
      .run(nowIso, String(conf.id));
    if (consumeRes.changes !== 1) {
      throw new AppError(
        ERROR_CODES.CONFIRMATION_ALREADY_USED,
        'Confirmation ID was already consumed.',
        409,
      );
    }

    db.prepare(
      `INSERT INTO orders
        (id, order_number, user_id, restaurant_id, cart_id, status, subtotal_paise, delivery_fee_paise, total_paise, delivery_address_encrypted, estimated_delivery, eta_minutes, confirmation_id, high_value_confirmed, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'PLACED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      orderId,
      orderNumber,
      user.id,
      rest.id,
      cart.id,
      cart.subtotal_paise,
      cart.delivery_fee_paise,
      cart.total_paise,
      deliveryAddrEncrypted,
      estDelivery,
      etaMinutes,
      confirmationHash,
      input.high_value_confirmed ? 1 : 0,
      nowIso,
      nowIso,
    );

    const insertOrderItem = db.prepare(
      `INSERT INTO order_items (id, order_id, dish_id, dish_name_snapshot, quantity, unit_price_paise, total_paise)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const item of cart.items) {
      insertOrderItem.run(
        crypto.randomUUID(),
        orderId,
        item.dish_id,
        item.dish_name,
        item.quantity,
        item.unit_price_paise,
        item.line_total_paise,
      );
    }

    const eventId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO order_events (id, order_id, status, event_description, created_at)
       VALUES (?, ?, 'PLACED', ?, ?)`,
    ).run(eventId, orderId, LIFECYCLE_DESCRIPTIONS.PLACED, nowIso);

    // Clear cart & bump version
    db.prepare('DELETE FROM cart_items WHERE cart_id = ?').run(cart.id);
    db.prepare(
      `UPDATE carts SET restaurant_id = NULL, subtotal_paise = 0, delivery_fee_paise = 0, total_paise = 0, version = version + 1, updated_at = ?
       WHERE id = ?`,
    ).run(nowIso, cart.id);

    // Record user preference memory
    upsertUserPreference(db, user.id, 'restaurant', rest.id, rest.name);
    upsertUserPreference(db, user.id, 'cuisine', rest.cuisine, rest.cuisine);
    for (const item of cart.items) {
      upsertUserPreference(db, user.id, 'dish', item.dish_id, item.dish_name);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const order = getOrder(user, orderId);
  orderEventsBus.emit(`order:${orderId}`, order);
  scheduleOrderLifecycle(orderId);
  return order;
}

function upsertUserPreference(
  db: ReturnType<typeof getDb>,
  userId: string,
  type: string,
  key: string,
  label: string,
) {
  const value = `${key}|${label}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO user_preferences (id, user_id, preference_type, preference_value, score, updated_at)
     VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT(user_id, preference_type, preference_value)
     DO UPDATE SET score = score + 1, updated_at = excluded.updated_at`,
  ).run(crypto.randomUUID(), userId, type, value, now);
}

export function getUserPreferences(userId: string) {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT preference_type, preference_value, score, updated_at FROM user_preferences WHERE user_id = ? ORDER BY score DESC LIMIT 20',
    )
    .all(userId) as Array<{ preference_type: string; preference_value: string; score: number; updated_at: string }>;
  return rows.map((r) => {
    const [key, label] = r.preference_value.split('|');
    return {
      type: r.preference_type,
      key,
      label: label || key,
      count: r.score,
      updated_at: r.updated_at,
    };
  });
}

function mapOrderRow(row: Record<string, unknown>): OrderView {
  const db = getDb();
  const orderId = String(row.id);
  const restRow = db.prepare('SELECT name, cuisine FROM restaurants WHERE id = ?').get(String(row.restaurant_id)) as
    | { name: string; cuisine: string }
    | undefined;
  const itemRows = db
    .prepare('SELECT * FROM order_items WHERE order_id = ?')
    .all(orderId) as Array<Record<string, unknown>>;
  const eventRows = db
    .prepare('SELECT * FROM order_events WHERE order_id = ? ORDER BY created_at ASC')
    .all(orderId) as Array<Record<string, unknown>>;

  const sub = Number(row.subtotal_paise);
  const fee = Number(row.delivery_fee_paise);
  const total = Number(row.total_paise);

  return {
    id: orderId,
    order_number: String(row.order_number),
    user_id: String(row.user_id),
    restaurant_id: String(row.restaurant_id),
    restaurant_name: restRow?.name ?? 'Unknown Restaurant',
    restaurant_cuisine: restRow?.cuisine ?? '',
    status: row.status as OrderStatus,
    subtotal_paise: sub,
    subtotal: paiseToRupees(sub),
    delivery_fee_paise: fee,
    delivery_fee: paiseToRupees(fee),
    total_paise: total,
    total: paiseToRupees(total),
    delivery_address: safeDecryptOrPlaceholder(String(row.delivery_address_encrypted)),
    estimated_delivery: String(row.estimated_delivery),
    eta_minutes: Number(row.eta_minutes),
    confirmation_id: String(row.confirmation_id).slice(0, 12) + '…',
    items: itemRows.map((i) => ({
      id: String(i.id),
      dish_id: String(i.dish_id),
      dish_name_snapshot: String(i.dish_name_snapshot),
      quantity: Number(i.quantity),
      unit_price_paise: Number(i.unit_price_paise),
      unit_price: paiseToRupees(Number(i.unit_price_paise)),
      total_paise: Number(i.total_paise),
      total: paiseToRupees(Number(i.total_paise)),
    })),
    events: eventRows.map((e) => ({
      id: String(e.id),
      order_id: String(e.order_id),
      status: e.status as OrderStatus,
      event_description: String(e.event_description),
      created_at: String(e.created_at),
    })),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function listOrders(user: UserProfile): OrderView[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(user.id) as Array<Record<string, unknown>>;
  return rows.map(mapOrderRow);
}

export function getOrder(user: UserProfile, orderIdOrNumber: string): OrderView {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM orders WHERE (id = ? OR order_number = ?) AND user_id = ?')
    .get(orderIdOrNumber, orderIdOrNumber, user.id) as Record<string, unknown> | undefined;
  if (!row) {
    throw new AppError(ERROR_CODES.ORDER_NOT_FOUND, `Order '${orderIdOrNumber}' not found.`, 404);
  }
  return mapOrderRow(row);
}

export function getOrderEvents(user: UserProfile, orderId: string): OrderEventRecord[] {
  return getOrder(user, orderId).events;
}

export function cancelOrder(user: UserProfile, orderIdOrNumber: string, reason?: string): OrderView {
  const db = getDb();
  const order = getOrder(user, orderIdOrNumber);
  if (order.status === 'CANCELLED') {
    throw new AppError(ERROR_CODES.ORDER_CANNOT_BE_CANCELLED, 'Order is already cancelled.', 400);
  }
  if (order.status === 'OUT_FOR_DELIVERY' || order.status === 'DELIVERED') {
    throw new AppError(
      ERROR_CODES.ORDER_CANNOT_BE_CANCELLED,
      `Order cannot be cancelled once it is ${order.status}.`,
      400,
    );
  }
  const now = new Date().toISOString();
  const desc = reason?.trim() ? `Order cancelled: ${reason.trim()}` : LIFECYCLE_DESCRIPTIONS.CANCELLED;

  db.exec('BEGIN IMMEDIATE TRANSACTION;');
  try {
    db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
      'CANCELLED',
      now,
      order.id,
      user.id,
    );
    db.prepare(
      'INSERT INTO order_events (id, order_id, status, event_description, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(crypto.randomUUID(), order.id, 'CANCELLED', desc, now);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  cancelOrderSimulator(order.id);
  const updated = getOrder(user, order.id);
  orderEventsBus.emit(`order:${order.id}`, updated);
  return updated;
}

// Independently testable order lifecycle simulator
const activeTimers = new Map<string, NodeJS.Timeout>();

export function advanceOrderStatus(orderId: string): OrderStatus | null {
  const db = getDb();
  const row = db
    .prepare('SELECT id, user_id, status FROM orders WHERE id = ?')
    .get(orderId) as { id: string; user_id: string; status: OrderStatus } | undefined;
  if (!row) return null;
  if (row.status === 'CANCELLED' || row.status === 'DELIVERED') return row.status;

  const idx = LIFECYCLE_ORDER.indexOf(row.status);
  if (idx < 0 || idx >= LIFECYCLE_ORDER.length - 1) return row.status;

  const nextStatus = LIFECYCLE_ORDER[idx + 1];
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE TRANSACTION;');
  try {
    const res = db
      .prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND status = ?')
      .run(nextStatus, now, orderId, row.status);
    if (res.changes === 1) {
      db.prepare(
        'INSERT INTO order_events (id, order_id, status, event_description, created_at) VALUES (?, ?, ?, ?, ?)',
      ).run(crypto.randomUUID(), orderId, nextStatus, LIFECYCLE_DESCRIPTIONS[nextStatus], now);
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const freshRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown>;
  orderEventsBus.emit(`order:${orderId}`, mapOrderRow(freshRow));
  return nextStatus;
}

export function cancelOrderSimulator(orderId: string) {
  const existing = activeTimers.get(orderId);
  if (existing) {
    clearInterval(existing);
    activeTimers.delete(orderId);
  }
}

export function scheduleOrderLifecycle(orderId: string) {
  cancelOrderSimulator(orderId);
  const intervalMs = Number(process.env.ORDER_SIM_INTERVAL_MS || 8000);
  if (intervalMs <= 0) return;

  const timer = setInterval(() => {
    const next = advanceOrderStatus(orderId);
    if (!next || next === 'DELIVERED' || next === 'CANCELLED') {
      cancelOrderSimulator(orderId);
    }
  }, intervalMs);
  timer.unref();
  activeTimers.set(orderId, timer);
}
