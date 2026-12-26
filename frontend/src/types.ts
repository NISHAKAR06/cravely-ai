export type NavPage =
  | 'chat'
  | 'history'
  | 'home'
  | 'restaurants'
  | 'orders'
  | 'favourites'
  | 'profile';

export interface ConversationSummary {
  id: string;
  title: string;
  message_count?: number;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description_plain?: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km?: number;
  travel_minutes?: number;
  eta_minutes: number;
  safe_dish_count?: number;
  min_dish_price?: number | null;
}

export interface DishSummary {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg' | string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  is_available: boolean;
  is_safe_for_user: boolean;
  blocked_reasons: string[];
}

export interface MenuResponse {
  restaurant: RestaurantSummary;
  user_safety_profile: {
    diet: string;
    allergens: string[];
    default_budget_inr: number;
  };
  dishes: DishSummary[];
}

export interface UserProfile {
  user_id: string;
  email: string;
  name: string;
  city: string;
  address_line: string;
  lat: number;
  lng: number;
  diet: 'jain' | 'veg' | 'eggetarian' | 'nonveg';
  allergens: string[];
  default_budget_inr: number;
}

export interface CartItem {
  dish_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  quantity: number;
  unit_price_inr: number;
  line_total_inr: number;
}

export interface CartState {
  empty: boolean;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    distance_km: number;
    travel_minutes: number;
  } | null;
  items: CartItem[];
  subtotal_inr: number;
  delivery_fee_inr: number;
  tax_inr: number;
  total_inr: number;
  eta_minutes: number | null;
  exceeds_default_budget: boolean;
  requires_high_value_confirmation: boolean;
  high_value_threshold_inr: number;
  warnings: string[];
}

export interface ToolTraceEntry {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  result?: Record<string, unknown>;
  guardrail_blocked?: boolean;
  latency_ms?: number;
  status: 'running' | 'done' | 'blocked';
}

export interface OrderStatusCardData {
  order_id: string;
  restaurant_name: string;
  status: string;
  total_inr: number;
  eta_minutes: number;
}

export interface ServiceNoticeData {
  title: string;
  message: string;
  retryable?: boolean;
  retry_prompt?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_calls?: ToolTraceEntry[];
  order_status?: OrderStatusCardData;
  service_notice?: ServiceNoticeData;
  provider?: string;
  latency_ms?: number;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  restaurant_id: string;
  restaurant_name: string;
  delivery_address: string;
  items: Array<{
    dish_id: string;
    name: string;
    quantity: number;
    unit_price_inr: number;
    line_total_inr: number;
  }>;
  subtotal_inr: number;
  delivery_fee_inr: number;
  tax_inr: number;
  total_inr: number;
  eta_minutes: number;
  exceeds_default_budget: boolean;
  requires_high_value_confirmation: boolean;
  high_value_acknowledged: boolean;
  high_value_threshold_inr: number;
  message: string;
}

export interface OrderRecord {
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: string;
  delivery_address: string;
  subtotal_inr: number;
  delivery_fee_inr: number;
  tax_inr: number;
  total_inr: number;
  eta_minutes: number;
  placed_at: string;
  items: Array<{
    dish_id: string;
    name: string;
    quantity: number;
    unit_price_inr: number;
    line_total_inr: number;
  }>;
  timeline: Array<{
    from_status: string | null;
    to_status: string;
    actor: string;
    note: string | null;
    timestamp: string;
  }>;
}

export interface GroupOrderItem {
  id: string;
  participant_name: string;
  dish_id: string;
  dish_name: string;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
  quantity: number;
  unit_price_inr: number;
  line_total_inr: number;
}

export interface GroupOrderMenuDish {
  id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  rating: number;
  is_available: boolean;
}

export interface GroupOrderRecord {
  id: string;
  share_code: string;
  share_path: string;
  title: string;
  status: 'OPEN' | 'LOCKED' | 'CANCELLED' | 'EXPIRED';
  is_host: boolean;
  expires_at: string;
  created_at: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    is_open: boolean;
    open_hours: string;
  };
  items: GroupOrderItem[];
  participants: Array<{ name: string; subtotal_inr: number }>;
  item_count: number;
  subtotal_inr: number;
  delivery_fee_inr: number;
  tax_inr: number;
  total_inr: number;
  menu?: GroupOrderMenuDish[];
}

