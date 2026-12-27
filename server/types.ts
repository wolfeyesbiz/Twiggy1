import { z } from 'zod';

export const ERROR_CODES = {
  INVALID_INPUT: 'INVALID_INPUT',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  RESTAURANT_NOT_FOUND: 'RESTAURANT_NOT_FOUND',
  RESTAURANT_CLOSED: 'RESTAURANT_CLOSED',
  DISH_NOT_FOUND: 'DISH_NOT_FOUND',
  DISH_NOT_AVAILABLE: 'DISH_NOT_AVAILABLE',
  ALLERGEN_VIOLATION: 'ALLERGEN_VIOLATION',
  DIET_VIOLATION: 'DIET_VIOLATION',
  BUDGET_EXCEEDED: 'BUDGET_EXCEEDED',
  ETA_EXCEEDED: 'ETA_EXCEEDED',
  CART_EMPTY: 'CART_EMPTY',
  CART_RESTAURANT_CONFLICT: 'CART_RESTAURANT_CONFLICT',
  CART_VERSION_MISMATCH: 'CART_VERSION_MISMATCH',
  CONFIRMATION_EXPIRED: 'CONFIRMATION_EXPIRED',
  CONFIRMATION_INVALID: 'CONFIRMATION_INVALID',
  CONFIRMATION_ALREADY_USED: 'CONFIRMATION_ALREADY_USED',
  HIGH_VALUE_CONFIRMATION_REQUIRED: 'HIGH_VALUE_CONFIRMATION_REQUIRED',
  ORDER_NOT_FOUND: 'ORDER_NOT_FOUND',
  ORDER_CANNOT_BE_CANCELLED: 'ORDER_CANNOT_BE_CANCELLED',
  RATE_LIMITED: 'RATE_LIMITED',
  AI_PROVIDER_ERROR: 'AI_PROVIDER_ERROR',
  DATABASE_ERROR: 'DATABASE_ERROR',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly retryable: boolean;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    statusCode = 400,
    retryable = false,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.retryable = retryable;
    this.details = details;
  }
}

export const SUPPORTED_DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type Diet = (typeof SUPPORTED_DIETS)[number];

export const SUPPORTED_CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
] as const;
export type City = (typeof SUPPORTED_CITIES)[number];

export const KNOWN_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;
export type Allergen = (typeof KNOWN_ALLERGENS)[number];

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nut: 'tree_nut',
  tree_nuts: 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  pistachio: 'tree_nut',
  walnut: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  paneer: 'dairy',
  ghee: 'dairy',
  butter: 'dairy',
  cream: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  seafood: 'shellfish',
};

export function normalizeAllergen(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return ALLERGEN_SYNONYMS[key] ?? key;
}

export function normalizeAllergens(list: string[] | null | undefined): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const item of list) {
    if (typeof item === 'string' && item.trim().length > 0) {
      out.add(normalizeAllergen(item));
    }
  }
  return Array.from(out);
}

export function normalizeDiet(raw: string | undefined | null): Diet {
  const v = (raw ?? 'nonveg').trim().toLowerCase().replace(/[\s-]+/g, '');
  if (v === 'veg' || v === 'vegetarian') return 'veg';
  if (v === 'jain') return 'jain';
  if (v === 'eggetarian' || v === 'egg') return 'eggetarian';
  return 'nonveg';
}

export const ORDER_STATES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATES)[number];

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  diet: Diet;
  allergens: string[];
  default_budget_paise: number;
  default_budget: number; // rupees convenience
  is_eval: boolean;
  created_at: string;
  updated_at: string;
}

export interface RestaurantRecord {
  id: string;
  name: string;
  description: string;
  cuisine: string;
  city: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  delivery_information: string;
  image_url: string;
}

export interface DishRecord {
  id: string;
  restaurant_id: string;
  name: string;
  description: string;
  category: string;
  price_paise: number;
  price: number; // rupees
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[] | null; // null represents unknown allergen metadata
  prep_minutes: number;
  rating: number;
  availability: boolean;
  ingredients: string[];
  image_url: string;
}

export interface EtaBreakdown {
  prep_minutes: number;
  travel_minutes: number;
  handling_buffer_minutes: number;
  total_minutes: number;
  distance_km: number;
  is_exact: boolean;
  estimation_method: 'haversine' | 'city_centroid_estimate';
  note: string;
}

export interface CartItemView {
  id: string;
  dish_id: string;
  dish_name: string;
  restaurant_id: string;
  quantity: number;
  unit_price_paise: number;
  unit_price: number;
  line_total_paise: number;
  line_total: number;
  special_instructions: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[] | null;
  prep_minutes: number;
  image_url: string;
  availability: boolean;
}

export interface CartView {
  id: string;
  user_id: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_city: string | null;
  restaurant_cuisine: string | null;
  restaurant_is_open: boolean | null;
  restaurant_open_hours: string | null;
  status: string;
  version: number;
  items: CartItemView[];
  item_count: number;
  subtotal_paise: number;
  subtotal: number;
  delivery_fee_paise: number;
  delivery_fee: number;
  total_paise: number;
  total: number;
  eta: EtaBreakdown | null;
  validation_warnings: string[];
  requires_high_value_confirmation: boolean;
  exceeds_user_budget: boolean;
  updated_at: string;
}

export interface OrderPreviewResult {
  confirmation_id: string;
  cart_version: number;
  expires_at: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItemView[];
  subtotal_paise: number;
  subtotal: number;
  delivery_fee_paise: number;
  delivery_fee: number;
  total_paise: number;
  total: number;
  delivery_address: string;
  special_instructions: string;
  eta: EtaBreakdown;
  warnings: string[];
  exceeds_budget: boolean;
  requires_high_value_confirmation: boolean;
  high_value_threshold: number;
}

export interface OrderEventRecord {
  id: string;
  order_id: string;
  status: OrderStatus;
  event_description: string;
  created_at: string;
}

export interface OrderView {
  id: string;
  order_number: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_cuisine: string;
  status: OrderStatus;
  subtotal_paise: number;
  subtotal: number;
  delivery_fee_paise: number;
  delivery_fee: number;
  total_paise: number;
  total: number;
  delivery_address: string;
  estimated_delivery: string;
  eta_minutes: number;
  confirmation_id: string;
  items: Array<{
    id: string;
    dish_id: string;
    dish_name_snapshot: string;
    quantity: number;
    unit_price_paise: number;
    unit_price: number;
    total_paise: number;
    total: number;
  }>;
  events: OrderEventRecord[];
  created_at: string;
  updated_at: string;
}

export const EvalTokenSchema = z.object({
  diet: z.enum(SUPPORTED_DIETS).default('veg'),
  allergens: z.array(z.string().max(40)).max(20).default([]),
  city: z.string().min(2).max(60).default('Bengaluru'),
  budget: z.number().finite().positive().max(100000).default(500),
  address: z.string().max(240).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
});

export const RegisterSchema = z.object({
  email: z.string().email().max(120),
  password: z.string().min(8).max(128),
  full_name: z.string().min(1).max(80).default('Twiggy Customer'),
  city: z.string().min(2).max(60).default('Bengaluru'),
  diet: z.enum(SUPPORTED_DIETS).default('veg'),
  allergens: z.array(z.string().max(40)).max(20).default([]),
  default_budget: z.number().finite().positive().max(100000).default(500),
});

export const LoginSchema = z.object({
  email: z.string().email().max(120),
  password: z.string().min(1).max(128),
});

export const ProfileUpdateSchema = z.object({
  full_name: z.string().min(1).max(80).optional(),
  phone: z.string().max(30).optional(),
  address: z.string().max(240).optional(),
  city: z.string().min(2).max(60).optional(),
  lat: z.number().finite().min(-90).max(90).nullable().optional(),
  lng: z.number().finite().min(-180).max(180).nullable().optional(),
  diet: z.enum(SUPPORTED_DIETS).optional(),
  allergens: z.array(z.string().max(40)).max(20).optional(),
  default_budget: z.number().finite().positive().max(100000).optional(),
});

export const AddCartItemSchema = z.object({
  dish_id: z.string().min(1).max(40),
  quantity: z.number().int().min(1).max(50).default(1),
  special_instructions: z.string().max(240).optional().default(''),
  replace_cart: z.boolean().optional().default(false),
});

export const UpdateCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(50),
  special_instructions: z.string().max(240).optional(),
});

export const OrderPreviewSchema = z.object({
  delivery_address: z.string().max(240).optional(),
  special_instructions: z.string().max(240).optional().default(''),
});

export const PlaceOrderSchema = z.object({
  confirmation_id: z.string().min(8).max(128),
  high_value_confirmed: z.boolean().optional().default(false),
});

export const CancelOrderSchema = z.object({
  reason: z.string().max(240).optional().default('Cancelled by user'),
});

export const HIGH_VALUE_THRESHOLD_PAISE = 200_000; // ₹2,000
export const DEFAULT_DELIVERY_FEE_PAISE = 3_500; // ₹35
export const FREE_DELIVERY_THRESHOLD_PAISE = 49_900; // ₹499
export const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Pune: { lat: 18.5204, lng: 73.8567 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
};

export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export const CUISINE_IMAGES: Record<string, string> = {
  'South Indian': '/src/assets/images/dish_south_indian_dosa_1798345924349.jpg',
  Biryani: '/src/assets/images/dish_biryani_feast_1798345924561.jpg',
  'North Indian': '/src/assets/images/dish_north_indian_paneer_1798345923939.jpg',
  'Street Food': '/src/assets/images/dish_pav_bhaji_1798347758847.jpg',
  Chinese: '/src/assets/images/dish_schezwan_fried_rice_1798347758838.jpg',
  Desserts: '/src/assets/images/dish_rasmalai_1798347757576.jpg',
  Healthy: '',
  Seafood: '',
};

const DISH_IMAGE_RULES: Array<{ pattern: RegExp; url: string }> = [
  { pattern: /\bidli\b/i, url: '/src/assets/images/dish_idli_sambar_1798347756375.jpg' },
  { pattern: /\bmedu vada\b/i, url: '/src/assets/images/dish_medu_vada_1798347756218.jpg' },
  { pattern: /\bmysore masala dosa\b|\bmasala dosa\b|\bdosa\b/i, url: '/src/assets/images/dish_south_indian_dosa_1798345924349.jpg' },
  { pattern: /\brasmalai\b/i, url: '/src/assets/images/dish_rasmalai_1798347757576.jpg' },
  { pattern: /\bfruit custard\b/i, url: '/src/assets/images/dish_fruit_custard_1798347756511.jpg' },
  { pattern: /\bgulab jamun\b/i, url: '/src/assets/images/dish_desserts_indian_1798345926224.jpg' },
  { pattern: /\bschezwan fried rice\b|\begg fried rice\b/i, url: '/src/assets/images/dish_schezwan_fried_rice_1798347758838.jpg' },
  { pattern: /\bveg hakka noodles\b|\bhakka noodles\b|\bchilli paneer\b/i, url: '/src/assets/images/dish_chinese_noodles_1798345924703.jpg' },
  { pattern: /\bpav bhaji\b/i, url: '/src/assets/images/dish_pav_bhaji_1798347758847.jpg' },
  { pattern: /\bpani puri\b|\bbhel puri\b/i, url: '/src/assets/images/dish_street_food_chaat_1798345924278.jpg' },
  { pattern: /\bpaneer butter masala\b|\bkadai paneer\b/i, url: '/src/assets/images/dish_north_indian_paneer_1798345923939.jpg' },
  { pattern: /\bbiryani\b/i, url: '/src/assets/images/dish_biryani_feast_1798345924561.jpg' },
];

export function resolveDishImage(dishName: string): string {
  for (const rule of DISH_IMAGE_RULES) {
    if (rule.pattern.test(dishName)) return rule.url;
  }
  return '';
}

