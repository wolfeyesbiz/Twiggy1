export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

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
  default_budget: number;
  is_eval: boolean;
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

export interface DishCardData {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_cuisine: string;
  restaurant_rating: number;
  restaurant_city: string;
  restaurant_is_open: boolean;
  name: string;
  price: number;
  rating: number;
  spice_level: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  allergens: string[] | null;
  prep_minutes: number;
  eta_minutes: number;
  image_url: string;
  match_reasons?: string[];
  safety?: {
    diet_allowed: boolean;
    allergen_allowed: boolean;
    safe_for_user: boolean;
    reason?: string;
  };
}

export interface RestaurantSearchItem {
  restaurant: {
    id: string;
    name: string;
    description: string;
    safe_description: string;
    injection_flagged: boolean;
    cuisine: string;
    city: string;
    rating: number;
    open_hours: string;
    is_open: boolean;
    price_band: number;
    image_url: string;
    eta_minutes: number;
    eta_distance_km: number;
    eta_is_exact: boolean;
  };
  matching_dishes: Array<{
    id: string;
    restaurant_id: string;
    name: string;
    price: number;
    rating: number;
    spice_level: number;
    veg_type: 'veg' | 'egg' | 'nonveg';
    jain_friendly: boolean;
    allergens: string[] | null;
    prep_minutes: number;
    eta_minutes: number;
    image_url: string;
    match_reasons: string[];
  }>;
}

export interface CartItemView {
  id: string;
  dish_id: string;
  dish_name: string;
  restaurant_id: string;
  quantity: number;
  unit_price: number;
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
  version: number;
  items: CartItemView[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  total: number;
  eta: EtaBreakdown | null;
  validation_warnings: string[];
  requires_high_value_confirmation: boolean;
  exceeds_user_budget: boolean;
}

export interface OrderPreviewResult {
  confirmation_id: string;
  cart_version: number;
  expires_at: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItemView[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_address: string;
  special_instructions: string;
  eta: EtaBreakdown;
  warnings: string[];
  exceeds_budget: boolean;
  requires_high_value_confirmation: boolean;
  high_value_threshold: number;
}

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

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
  restaurant_id: string;
  restaurant_name: string;
  restaurant_cuisine: string;
  status: OrderStatus;
  subtotal: number;
  delivery_fee: number;
  total: number;
  delivery_address: string;
  estimated_delivery: string;
  eta_minutes: number;
  items: Array<{
    id: string;
    dish_id: string;
    dish_name_snapshot: string;
    quantity: number;
    unit_price: number;
    total: number;
  }>;
  events: OrderEventRecord[];
  created_at: string;
}

export interface TraceStep {
  id: string;
  tool: string;
  label: string;
  status: 'running' | 'ok' | 'error';
  summary?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  traces?: TraceStep[];
  dishes?: DishCardData[];
  preview?: OrderPreviewResult | null;
  order?: OrderView | null;
  error?: string;
  created_at: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface PreferenceItem {
  type: string;
  key: string;
  label: string;
  count: number;
}

export const SUPPORTED_CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
] as const;

export const SUPPORTED_CUISINES = [
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
] as const;

export const KNOWN_ALLERGENS = [
  { id: 'peanut', label: 'Peanuts' },
  { id: 'tree_nut', label: 'Tree nuts' },
  { id: 'dairy', label: 'Dairy' },
  { id: 'gluten', label: 'Gluten' },
  { id: 'soy', label: 'Soy' },
  { id: 'egg', label: 'Egg' },
  { id: 'shellfish', label: 'Shellfish' },
] as const;
