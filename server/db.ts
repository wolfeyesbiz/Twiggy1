import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  CUISINE_IMAGES,
  resolveDishImage,
  rupeesToPaise,
  type RestaurantRecord,
  type DishRecord,
} from './types.ts';
import { logEvent } from './security.ts';

// Active commerce database: local SQLite (data/twiggy.db, WAL mode, foreign keys enabled).
// Supabase (server/supabase.ts) is used only for optional user authentication;
// supabase/migrations/001_init.sql is an optional future PostgreSQL migration reference.
const DB_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DB_DIR, 'twiggy.db');
const DATASET_DIR = path.join(DB_DIR, 'twiggy_genie_v1');

let dbInstance: DatabaseSync | null = null;

function inferDishCategory(name: string, cuisine: string): string {
  const lower = name.toLowerCase();
  if (/dosa|idli|vada|uttapam|pongal|appam/.test(lower)) return 'South Indian Staples';
  if (/biryani|pulao/.test(lower)) return 'Biryani & Rice';
  if (/noodle|fried rice|manchurian|momos|dim sum|chilli|chili|schezwan/.test(lower)) return 'Indo-Chinese';
  if (/chaat|pani puri|bhel|samosa|pav|vada pav|tikki|kachori|dabeli/.test(lower)) return 'Street Food';
  if (/jamun|kheer|halwa|brownie|cake|ice cream|rasmalai|laddu|payasam|falooda|pastry|cheesecake|sweet|barfi/.test(lower)) return 'Desserts';
  if (/salad|bowl|smoothie|quinoa|oats|sprout|grilled|soup|wrap/.test(lower)) return 'Healthy & Light';
  if (/prawn|fish|crab|seafood|calamari/.test(lower)) return 'Seafood';
  if (/paneer|dal|curry|masala|tikka|naan|roti|paratha|korma|kadai|butter|makhani/.test(lower)) return 'Mains & Curries';
  return cuisine;
}

function inferIngredients(name: string, vegType: string, allergens: string[]): string[] {
  const items = new Set<string>();
  const lower = name.toLowerCase();
  if (/paneer/.test(lower)) items.add('paneer');
  if (/chicken/.test(lower)) items.add('chicken');
  if (/mutton|lamb/.test(lower)) items.add('mutton');
  if (/prawn|shrimp/.test(lower)) items.add('prawns');
  if (/fish/.test(lower)) items.add('fish');
  if (/egg/.test(lower) || vegType === 'egg') items.add('egg');
  if (/rice|biryani|pulao|dosa|idli/.test(lower)) items.add('rice');
  if (/noodle|naan|roti|paratha|pav|samosa/.test(lower)) items.add('wheat flour');
  if (/dal|sambar|lentil/.test(lower)) items.add('lentils');
  if (/masala|curry|tikka/.test(lower)) items.add('aromatic Indian spices');
  for (const a of allergens) items.add(a.replace('_', ' '));
  if (items.size === 0) items.add('fresh seasonal ingredients');
  return Array.from(items);
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(DB_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  seedDatasetIfEmpty(db);
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone_encrypted TEXT NOT NULL DEFAULT '',
      address_encrypted TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT 'Bengaluru',
      lat REAL,
      lng REAL,
      diet TEXT NOT NULL DEFAULT 'veg' CHECK (diet IN ('veg','jain','eggetarian','nonveg')),
      allergens_json TEXT NOT NULL DEFAULT '[]',
      default_budget_paise INTEGER NOT NULL DEFAULT 50000,
      is_eval INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      city TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      rating REAL NOT NULL,
      open_hours TEXT NOT NULL,
      is_open INTEGER NOT NULL DEFAULT 1,
      price_band INTEGER NOT NULL DEFAULT 2,
      delivery_information TEXT NOT NULL,
      image_url TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);
    CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine ON restaurants(cuisine);
    CREATE INDEX IF NOT EXISTS idx_restaurants_open ON restaurants(is_open);

    CREATE TABLE IF NOT EXISTS dishes (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      price_paise INTEGER NOT NULL,
      veg_type TEXT NOT NULL CHECK (veg_type IN ('veg','egg','nonveg')),
      jain_friendly INTEGER NOT NULL DEFAULT 0,
      spice_level INTEGER NOT NULL DEFAULT 1,
      allergens_json TEXT,
      prep_minutes INTEGER NOT NULL,
      rating REAL NOT NULL,
      availability INTEGER NOT NULL DEFAULT 1,
      ingredients_json TEXT NOT NULL DEFAULT '[]',
      image_url TEXT NOT NULL,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes(restaurant_id);
    CREATE INDEX IF NOT EXISTS idx_dishes_veg_type ON dishes(veg_type);
    CREATE INDEX IF NOT EXISTS idx_dishes_jain ON dishes(jain_friendly);
    CREATE INDEX IF NOT EXISTS idx_dishes_price ON dishes(price_paise);

    CREATE TABLE IF NOT EXISTS carts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      restaurant_id TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      version INTEGER NOT NULL DEFAULT 1,
      subtotal_paise INTEGER NOT NULL DEFAULT 0,
      delivery_fee_paise INTEGER NOT NULL DEFAULT 0,
      total_paise INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id TEXT PRIMARY KEY,
      cart_id TEXT NOT NULL,
      dish_id TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_price_paise INTEGER NOT NULL,
      special_instructions TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE,
      FOREIGN KEY (dish_id) REFERENCES dishes(id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_cart_items_unique ON cart_items(cart_id, dish_id);

    CREATE TABLE IF NOT EXISTS order_confirmations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      cart_id TEXT NOT NULL,
      confirmation_hash TEXT NOT NULL UNIQUE,
      cart_version INTEGER NOT NULL,
      delivery_address_encrypted TEXT NOT NULL,
      special_instructions TEXT NOT NULL DEFAULT '',
      total_paise INTEGER NOT NULL,
      snapshot_json TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_confirmations_hash ON order_confirmations(confirmation_hash);
    CREATE INDEX IF NOT EXISTS idx_confirmations_user ON order_confirmations(user_id);

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      cart_id TEXT,
      status TEXT NOT NULL CHECK (status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')),
      subtotal_paise INTEGER NOT NULL,
      delivery_fee_paise INTEGER NOT NULL,
      total_paise INTEGER NOT NULL,
      delivery_address_encrypted TEXT NOT NULL,
      estimated_delivery TEXT NOT NULL,
      eta_minutes INTEGER NOT NULL,
      confirmation_id TEXT NOT NULL UNIQUE,
      high_value_confirmed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
    );
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      dish_id TEXT NOT NULL,
      dish_name_snapshot TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price_paise INTEGER NOT NULL,
      total_paise INTEGER NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

    CREATE TABLE IF NOT EXISTS order_events (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      status TEXT NOT NULL,
      event_description TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id);

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      last_interaction_id TEXT,
      pending_confirmation_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id);

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user','assistant','system')),
      encrypted_content TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id);

    CREATE TABLE IF NOT EXISTS user_preferences (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      preference_type TEXT NOT NULL,
      preference_value TEXT NOT NULL,
      score REAL NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_user_prefs_unique ON user_preferences(user_id, preference_type, preference_value);

    CREATE TABLE IF NOT EXISTS tool_audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      source TEXT NOT NULL,
      tool_name TEXT NOT NULL,
      success INTEGER NOT NULL,
      error_code TEXT,
      latency_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON tool_audit_logs(user_id);
  `);
}

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export function seedDatasetIfEmpty(db: DatabaseSync): { restaurants: number; dishes: number; skipped: boolean } {
  const existingR = (db.prepare('SELECT COUNT(*) as c FROM restaurants').get() as { c: number }).c;
  const existingD = (db.prepare('SELECT COUNT(*) as c FROM dishes').get() as { c: number }).c;
  if (existingR >= 120 && existingD >= 3000) {
    syncDishImages(db);
    return { restaurants: existingR, dishes: existingD, skipped: true };
  }

  const rPath = path.join(DATASET_DIR, 'restaurants.json');
  const dPath = path.join(DATASET_DIR, 'dishes.json');
  if (!fs.existsSync(rPath) || !fs.existsSync(dPath)) {
    throw new Error(`Dataset files not found at ${DATASET_DIR}`);
  }

  const restaurants: RawRestaurant[] = JSON.parse(fs.readFileSync(rPath, 'utf8'));
  const dishes: RawDish[] = JSON.parse(fs.readFileSync(dPath, 'utf8'));
  const now = new Date().toISOString();

  const insertRestaurant = db.prepare(`
    INSERT OR REPLACE INTO restaurants
      (id, name, description, cuisine, city, lat, lng, rating, open_hours, is_open, price_band, delivery_information, image_url, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDish = db.prepare(`
    INSERT OR REPLACE INTO dishes
      (id, restaurant_id, name, description, category, price_paise, veg_type, jain_friendly, spice_level, allergens_json, prep_minutes, rating, availability, ingredients_json, image_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const restaurantCuisineMap = new Map<string, string>();
  let rCount = 0;
  let dCount = 0;
  let errors = 0;

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const r of restaurants) {
      if (!r.id || !r.name || !r.city) {
        errors++;
        continue;
      }
      const imageUrl = CUISINE_IMAGES[r.cuisine] ?? '';
      const deliveryInfo = r.is_open
        ? `Open ${r.open_hours} · Prep + Haversine travel ETA`
        : `Currently closed · Regular hours ${r.open_hours}`;
      insertRestaurant.run(
        r.id,
        r.name,
        r.description ?? '',
        r.cuisine ?? 'Indian',
        r.city,
        Number(r.lat),
        Number(r.lng),
        Number(r.rating),
        r.open_hours ?? '10:00-23:00',
        r.is_open ? 1 : 0,
        Number(r.price_band ?? 2),
        deliveryInfo,
        imageUrl,
        now,
      );
      restaurantCuisineMap.set(r.id, r.cuisine);
      rCount++;
    }

    for (const d of dishes) {
      const cuisine = restaurantCuisineMap.get(d.restaurant_id);
      if (!d.id || !cuisine || typeof d.price !== 'number' || d.price <= 0) {
        errors++;
        continue;
      }
      const allergensList = Array.isArray(d.allergens) ? d.allergens : null;
      const category = inferDishCategory(d.name, cuisine);
      const ingredients = inferIngredients(d.name, d.veg_type, allergensList ?? []);
      const imageUrl = resolveDishImage(d.name);

      const spiceDesc =
        d.spice_level >= 4 ? 'Fiery & bold' :
        d.spice_level === 3 ? 'Medium spiced' :
        d.spice_level >= 1 ? 'Mildly spiced' : 'Sweet / non-spicy';
      const desc = `${spiceDesc} ${d.veg_type === 'veg' ? 'vegetarian' : d.veg_type === 'egg' ? 'eggetarian' : 'non-veg'} ${category.toLowerCase()} prepared fresh in ~${d.prep_minutes} mins.`;

      insertDish.run(
        d.id,
        d.restaurant_id,
        d.name,
        desc,
        category,
        rupeesToPaise(d.price),
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        Number(d.spice_level ?? 0),
        allergensList === null ? null : JSON.stringify(allergensList),
        Number(d.prep_minutes ?? 15),
        Number(d.rating ?? 4.0),
        1,
        JSON.stringify(ingredients),
        imageUrl,
      );
      dCount++;
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  logEvent('info', 'dataset_imported', { restaurants: rCount, dishes: dCount, errors });
  return { restaurants: rCount, dishes: dCount, skipped: false };
}

function syncDishImages(db: DatabaseSync) {
  const dishRows = db.prepare('SELECT id, name, image_url FROM dishes').all() as Array<{
    id: string;
    name: string;
    image_url: string;
  }>;
  const updateDishImg = db.prepare('UPDATE dishes SET image_url = ? WHERE id = ?');
  const restRows = db.prepare('SELECT id, cuisine, image_url FROM restaurants').all() as Array<{
    id: string;
    cuisine: string;
    image_url: string;
  }>;
  const updateRestImg = db.prepare('UPDATE restaurants SET image_url = ? WHERE id = ?');

  let updatedDishes = 0;
  let updatedRests = 0;
  db.exec('BEGIN TRANSACTION;');
  try {
    for (const row of dishRows) {
      const target = resolveDishImage(row.name);
      if (row.image_url !== target) {
        updateDishImg.run(target, row.id);
        updatedDishes++;
      }
    }
    for (const row of restRows) {
      const target = CUISINE_IMAGES[row.cuisine] ?? '';
      if (row.image_url !== target) {
        updateRestImg.run(target, row.id);
        updatedRests++;
      }
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
  if (updatedDishes > 0 || updatedRests > 0) {
    logEvent('info', 'dish_images_synced', { updated_dishes: updatedDishes, updated_restaurants: updatedRests });
  }
}

export function mapRestaurantRow(row: Record<string, unknown>): RestaurantRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description ?? ''),
    cuisine: String(row.cuisine),
    city: String(row.city),
    lat: Number(row.lat),
    lng: Number(row.lng),
    rating: Number(row.rating),
    open_hours: String(row.open_hours),
    is_open: Boolean(row.is_open),
    price_band: Number(row.price_band),
    delivery_information: String(row.delivery_information ?? ''),
    image_url: String(row.image_url ?? ''),
  };
}

export function mapDishRow(row: Record<string, unknown>): DishRecord {
  const allergensRaw = row.allergens_json;
  let allergens: string[] | null = null;
  if (typeof allergensRaw === 'string') {
    try {
      const parsed = JSON.parse(allergensRaw);
      allergens = Array.isArray(parsed) ? parsed : null;
    } catch {
      allergens = null;
    }
  }
  let ingredients: string[] = [];
  if (typeof row.ingredients_json === 'string') {
    try {
      const parsed = JSON.parse(row.ingredients_json);
      if (Array.isArray(parsed)) ingredients = parsed;
    } catch {
      ingredients = [];
    }
  }
  const pricePaise = Number(row.price_paise);
  return {
    id: String(row.id),
    restaurant_id: String(row.restaurant_id),
    name: String(row.name),
    description: String(row.description ?? ''),
    category: String(row.category ?? ''),
    price_paise: pricePaise,
    price: pricePaise / 100,
    veg_type: row.veg_type as 'veg' | 'egg' | 'nonveg',
    jain_friendly: Boolean(row.jain_friendly),
    spice_level: Number(row.spice_level),
    allergens,
    prep_minutes: Number(row.prep_minutes),
    rating: Number(row.rating),
    availability: Boolean(row.availability),
    ingredients,
    image_url: String(row.image_url ?? ''),
  };
}
