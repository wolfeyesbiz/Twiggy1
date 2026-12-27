import type {
  CartView,
  ChatMessage,
  ConversationSummary,
  Diet,
  DishCardData,
  OrderPreviewResult,
  OrderView,
  PreferenceItem,
  RestaurantSearchItem,
  TraceStep,
  UserProfile,
} from '../types';

// Keep auth token strictly in JS memory (never localStorage or sessionStorage).
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export class ApiError extends Error {
  code: string;
  retryable: boolean;
  status: number;
  constructor(code: string, message: string, retryable = false, status = 400) {
    super(message);
    this.code = code;
    this.retryable = retryable;
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch(path, { ...init, headers });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = json?.error;
    throw new ApiError(
      err?.code || 'INTERNAL_SERVER_ERROR',
      err?.message || `Request failed (${res.status})`,
      Boolean(err?.retryable),
      res.status,
    );
  }
  return json as T;
}

export const api = {
  health: () =>
    request<{
      success: true;
      data: {
        status: string;
        groq_configured: boolean;
        ai_provider: string;
        groq_model: string;
        mcp_endpoint: string;
        cities: string[];
        cuisines: string[];
        restaurant_count: number;
        dish_count: number;
      };
    }>('/api/health'),

  issueEvalToken: (payload: { diet: Diet; allergens: string[]; city: string; budget: number }) =>
    request<{ token: string; expires_at: string; user: UserProfile }>('/api/eval/token', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    city: string;
    diet: Diet;
    allergens: string[];
    default_budget: number;
  }) =>
    request<{ success: true; data: { user: UserProfile; token: string } }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (email: string, password: string) =>
    request<{ success: true; data: { user: UserProfile; token: string } }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  confirmSupabaseAuth: (payload: { access_token?: string; token_hash?: string; type?: string }) =>
    request<{ success: true; data: { user: UserProfile; token: string } }>('/api/auth/supabase-confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => request<{ success: true }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<{ success: true; data: { user: UserProfile } }>('/api/auth/me'),

  updateProfile: (updates: Partial<{
    full_name: string;
    phone: string;
    address: string;
    city: string;
    diet: Diet;
    allergens: string[];
    default_budget: number;
  }>) =>
    request<{ success: true; data: { user: UserProfile } }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }),

  preferences: () =>
    request<{ success: true; data: { preferences: PreferenceItem[] } }>('/api/preferences'),

  searchRestaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') sp.set(k, String(v));
    }
    return request<{
      success: true;
      data: {
        results: RestaurantSearchItem[];
        total_restaurants_matched: number;
        retrieval_method: string;
      };
    }>(`/api/restaurants?${sp.toString()}`);
  },

  getMenu: (restaurantId: string) =>
    request<{
      success: true;
      data: {
        restaurant: RestaurantSearchItem['restaurant'];
        dishes: Array<{
          id: string;
          restaurant_id: string;
          name: string;
          description: string;
          category: string;
          price: number;
          veg_type: 'veg' | 'egg' | 'nonveg';
          jain_friendly: boolean;
          spice_level: number;
          allergens: string[] | null;
          prep_minutes: number;
          eta_minutes: number;
          rating: number;
          image_url: string;
        }>;
      };
    }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`),

  getCart: () => request<{ success: true; data: CartView }>('/api/cart'),

  addToCart: (dish_id: string, quantity = 1, replace_cart = false, special_instructions = '') =>
    request<{ success: true; data: CartView }>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity, replace_cart, special_instructions }),
    }),

  updateCartItem: (itemId: string, quantity: number) =>
    request<{ success: true; data: CartView }>(`/api/cart/items/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),

  removeCartItem: (itemId: string) =>
    request<{ success: true; data: CartView }>(`/api/cart/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
    }),

  clearCart: () => request<{ success: true; data: CartView }>('/api/cart', { method: 'DELETE' }),

  previewOrder: (delivery_address?: string, special_instructions = '') =>
    request<{ success: true; data: OrderPreviewResult }>('/api/orders/preview', {
      method: 'POST',
      body: JSON.stringify({ delivery_address, special_instructions }),
    }),

  placeOrder: (confirmation_id: string, high_value_confirmed = false, conversation_id?: string) =>
    request<{ success: true; data: OrderView }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, high_value_confirmed, conversation_id }),
    }),

  listOrders: () => request<{ success: true; data: { orders: OrderView[] } }>('/api/orders'),

  cancelOrder: (orderId: string, reason = 'Cancelled by customer') =>
    request<{ success: true; data: OrderView }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  listConversations: () =>
    request<{ success: true; data: { conversations: ConversationSummary[] } }>('/api/conversations'),

  createConversation: (title = 'New chat') =>
    request<{ success: true; data: ConversationSummary }>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),

  getMessages: (conversationId: string) =>
    request<{
      success: true;
      data: {
        conversation: ConversationSummary;
        messages: Array<{
          id: string;
          role: 'user' | 'assistant';
          content: string;
          metadata: {
            traces?: TraceStep[];
            dishes?: DishCardData[];
            preview?: OrderPreviewResult | null;
            order?: OrderView | null;
          };
          created_at: string;
        }>;
      };
    }>(`/api/conversations/${encodeURIComponent(conversationId)}/messages`),

  deleteConversation: (conversationId: string) =>
    request<{ success: true }>(`/api/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'DELETE',
    }),
};

export interface StreamHandlers {
  onSession?: (conversationId: string) => void;
  onTrace?: (step: TraceStep) => void;
  onDishes?: (dishes: DishCardData[]) => void;
  onCart?: (cart: CartView) => void;
  onPreview?: (preview: OrderPreviewResult) => void;
  onOrder?: (order: OrderView) => void;
  onDelta?: (text: string) => void;
  onDone?: (payload: { conversation_id: string; text: string; cart: CartView }) => void;
  onError?: (err: { code: string; message: string; retryable: boolean }) => void;
}

export async function streamGenieChat(
  message: string,
  conversationId: string | null,
  handlers: StreamHandlers,
): Promise<void> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: JSON.stringify({ message, conversation_id: conversationId ?? '' }),
  });

  if (!res.ok || !res.body) {
    const json = await res.json().catch(() => null);
    handlers.onError?.({
      code: json?.error?.code || 'INTERNAL_SERVER_ERROR',
      message: json?.error?.message || `Chat failed (${res.status})`,
      retryable: true,
    });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      if (!frame.trim()) continue;
      let event = 'message';
      let dataStr = '';
      for (const line of frame.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        const data = JSON.parse(dataStr);
        if (event === 'session') handlers.onSession?.(data.conversation_id);
        else if (event === 'trace') handlers.onTrace?.(data);
        else if (event === 'dishes') handlers.onDishes?.(data);
        else if (event === 'cart') handlers.onCart?.(data);
        else if (event === 'preview') handlers.onPreview?.(data);
        else if (event === 'order') handlers.onOrder?.(data);
        else if (event === 'delta') handlers.onDelta?.(data.text);
        else if (event === 'done') handlers.onDone?.(data);
        else if (event === 'error') handlers.onError?.(data);
      } catch {
        // Ignore malformed SSE chunk
      }
    }
  }
}

export function subscribeOrderStream(
  orderId: string,
  onOrder: (order: OrderView) => void,
): () => void {
  const controller = new AbortController();
  (async () => {
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/stream`, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
        signal: controller.signal,
      });
      if (!res.ok || !res.body) return;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split('\n\n');
        buf = parts.pop() ?? '';
        for (const p of parts) {
          const line = p.split('\n').find((l) => l.startsWith('data:'));
          if (!line) continue;
          try {
            const payload = JSON.parse(line.slice(5).trim());
            if (payload.type === 'order' && payload.order) onOrder(payload.order);
          } catch {
            // Skip invalid frame
          }
        }
      }
    } catch {
      // Closed / aborted
    }
  })();
  return () => controller.abort();
}

export function formatRupees(value: number): string {
  return `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function hydrateMessages(
  rows: Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    metadata: {
      traces?: TraceStep[];
      dishes?: DishCardData[];
      preview?: OrderPreviewResult | null;
      order?: OrderView | null;
    };
    created_at: string;
  }>,
): ChatMessage[] {
  return rows.map((r) => ({
    id: r.id,
    role: r.role,
    content: r.content,
    traces: r.metadata?.traces,
    dishes: r.metadata?.dishes,
    preview: r.metadata?.preview ?? null,
    order: r.metadata?.order ?? null,
    created_at: r.created_at,
  }));
}
