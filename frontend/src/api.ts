import type {
  CartState,
  ChatMessage,
  ConversationSummary,
  GroupOrderRecord,
  MenuResponse,
  OrderPreview,
  OrderRecord,
  RestaurantSummary,
  ToolTraceEntry,
  UserProfile,
} from './types';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/+$/, '');

export function getMcpEndpointUrl(): string {
  if (API_BASE) {
    return `${API_BASE}/mcp`;
  }
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/mcp`;
  }
  return '/mcp';
}

export interface ClientApiKeys {
  geminiKey: string;
  groqKey: string;
  openrouterKey: string;
  providerOrder: string;
}

const API_KEYS_STORAGE = 'twiggy_client_api_keys';

export function loadClientApiKeys(): ClientApiKeys {
  try {
    const raw = localStorage.getItem(API_KEYS_STORAGE);
    if (!raw) {
      return {
        geminiKey: '',
        groqKey: '',
        openrouterKey: '',
        providerOrder: 'gemini,groq,openrouter',
      };
    }
    const parsed = JSON.parse(raw) as Partial<ClientApiKeys>;
    return {
      geminiKey: parsed.geminiKey || '',
      groqKey: parsed.groqKey || '',
      openrouterKey: parsed.openrouterKey || '',
      providerOrder: parsed.providerOrder || 'gemini,groq,openrouter',
    };
  } catch {
    return {
      geminiKey: '',
      groqKey: '',
      openrouterKey: '',
      providerOrder: 'gemini,groq,openrouter',
    };
  }
}

export function saveClientApiKeys(keys: ClientApiKeys): void {
  localStorage.setItem(API_KEYS_STORAGE, JSON.stringify(keys));
}

export function clearClientApiKeys(): void {
  localStorage.removeItem(API_KEYS_STORAGE);
}

export function hasAnyClientApiKey(keys: ClientApiKeys): boolean {
  return Boolean(keys.geminiKey.trim() || keys.groqKey.trim() || keys.openrouterKey.trim());
}

function headers(token?: string | null, apiKeys?: ClientApiKeys): HeadersInit {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) h['Authorization'] = `Bearer ${token}`;
  if (apiKeys) {
    if (apiKeys.geminiKey.trim()) h['X-Gemini-Api-Key'] = apiKeys.geminiKey.trim();
    if (apiKeys.groqKey.trim()) h['X-Groq-Api-Key'] = apiKeys.groqKey.trim();
    if (apiKeys.openrouterKey.trim()) h['X-OpenRouter-Api-Key'] = apiKeys.openrouterKey.trim();
    if (apiKeys.providerOrder.trim()) h['X-LLM-Provider-Order'] = apiKeys.providerOrder.trim();
  }
  return h;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      message = body.message || body.detail || message;
    } catch {
      // ignore
    }
    throw new ApiError(message, res.status);
  }
  return res.json() as Promise<T>;
}

export async function signup(payload: {
  email: string;
  password: string;
  name: string;
  city: string;
  address_line: string;
  diet: string;
  allergens: string[];
  default_budget_inr: number;
}): Promise<{ token: string; user: UserProfile }> {
  const res = await fetch(`${API_BASE}/api/v1/auth/signup`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function login(
  email: string,
  password: string
): Promise<{ token: string; user: UserProfile }> {
  const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ email, password }),
  });
  return handleJson(res);
}

export async function createDemoEvalToken(payload: {
  diet: string;
  allergens: string[];
  city: string;
  budget: number;
}): Promise<{ token: string }> {
  const res = await fetch(`${API_BASE}/api/eval/token`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function getProfile(token: string): Promise<UserProfile> {
  const res = await fetch(`${API_BASE}/api/v1/profile`, { headers: headers(token) });
  return handleJson(res);
}

export async function updateProfile(
  token: string,
  payload: Partial<UserProfile>
): Promise<UserProfile> {
  const res = await fetch(`${API_BASE}/api/v1/profile`, {
    method: 'PATCH',
    headers: headers(token),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function changePassword(
  token: string,
  payload: { current_password: string; new_password: string }
): Promise<{ updated: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/api/v1/profile/password`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function issueMcpToken(token: string): Promise<{ token: string }> {
  const res = await fetch(`${API_BASE}/api/v1/profile/mcp-token`, {
    method: 'POST',
    headers: headers(token),
  });
  return handleJson(res);
}

export async function getCart(token: string): Promise<CartState> {
  const res = await fetch(`${API_BASE}/api/v1/cart`, { headers: headers(token) });
  return handleJson(res);
}

export async function updateCartQty(
  token: string,
  dishId: string,
  quantity: number
): Promise<CartState> {
  const res = await fetch(`${API_BASE}/api/v1/cart/items/${dishId}`, {
    method: 'PATCH',
    headers: headers(token),
    body: JSON.stringify({ quantity }),
  });
  return handleJson(res);
}

export async function previewOrder(
  token: string,
  acknowledgeHighValue = false
): Promise<OrderPreview> {
  const res = await fetch(`${API_BASE}/api/v1/orders/preview`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ acknowledge_high_value: acknowledgeHighValue }),
  });
  return handleJson(res);
}

export async function placeOrder(
  token: string,
  confirmationId: string,
  acknowledgeHighValue = false
): Promise<OrderRecord> {
  const res = await fetch(`${API_BASE}/api/v1/orders`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({
      confirmation_id: confirmationId,
      acknowledge_high_value: acknowledgeHighValue,
    }),
  });
  return handleJson(res);
}

export async function listOrders(token: string): Promise<{ orders: OrderRecord[]; count: number }> {
  const res = await fetch(`${API_BASE}/api/v1/orders`, { headers: headers(token) });
  return handleJson(res);
}

export async function listConversations(
  token: string
): Promise<{ conversations: ConversationSummary[] }> {
  const res = await fetch(`${API_BASE}/api/v1/conversations`, {
    headers: headers(token),
  });
  return handleJson(res);
}

export async function deleteConversation(
  token: string,
  conversationId: string
): Promise<{ deleted: boolean; id: string }> {
  const res = await fetch(`${API_BASE}/api/v1/conversations/${conversationId}`, {
    method: 'DELETE',
    headers: headers(token),
  });
  return handleJson(res);
}

export async function getConversationMessages(
  token: string,
  conversationId: string
): Promise<{ messages: ChatMessage[] }> {
  const res = await fetch(`${API_BASE}/api/v1/conversations/${conversationId}/messages`, {
    headers: headers(token),
  });
  return handleJson(res);
}

export async function cancelOrder(token: string, orderId: string): Promise<OrderRecord> {
  const res = await fetch(`${API_BASE}/api/v1/orders/${orderId}/cancel`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ reason: 'Cancelled from web app' }),
  });
  return handleJson(res);
}

export async function tickSimulator(token: string): Promise<void> {
  await fetch(`${API_BASE}/api/v1/simulator/tick`, {
    method: 'POST',
    headers: headers(token),
  });
}

// -----------------------------------------------------------------------------
// Manual Food Discovery, Menu & Favourites APIs
// -----------------------------------------------------------------------------
export async function searchRestaurants(
  token: string,
  params: {
    query?: string;
    city?: string;
    cuisine?: string;
    max_price?: number;
    min_rating?: number;
    max_eta_minutes?: number;
    include_closed?: boolean;
    limit?: number;
  } = {}
): Promise<{ restaurants: RestaurantSummary[]; count: number }> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '' && v !== null) qs.set(k, String(v));
  });
  const res = await fetch(`${API_BASE}/api/v1/restaurants?${qs.toString()}`, {
    headers: headers(token),
  });
  return handleJson(res);
}

export async function getRestaurantMenu(
  token: string,
  restaurantId: string,
  params: { query?: string; only_safe?: boolean } = {}
): Promise<MenuResponse> {
  const qs = new URLSearchParams();
  if (params.query) qs.set('query', params.query);
  if (params.only_safe) qs.set('only_safe', 'true');
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await fetch(`${API_BASE}/api/v1/restaurants/${restaurantId}/menu${suffix}`, {
    headers: headers(token),
  });
  return handleJson(res);
}

export async function addCartItem(
  token: string,
  dishId: string,
  quantity = 1,
  replaceIfDifferent = false
): Promise<CartState> {
  const res = await fetch(`${API_BASE}/api/v1/cart/items`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({
      dish_id: dishId,
      quantity,
      replace_cart_if_different_restaurant: replaceIfDifferent,
    }),
  });
  return handleJson(res);
}

export async function listFavourites(
  token: string
): Promise<{ favourites: RestaurantSummary[]; count: number }> {
  const res = await fetch(`${API_BASE}/api/v1/favourites`, { headers: headers(token) });
  return handleJson(res);
}

export async function addFavourite(token: string, restaurantId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/v1/favourites/${restaurantId}`, {
    method: 'POST',
    headers: headers(token),
  });
  await handleJson(res);
}

export async function removeFavourite(token: string, restaurantId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/v1/favourites/${restaurantId}`, {
    method: 'DELETE',
    headers: headers(token),
  });
  await handleJson(res);
}

// -----------------------------------------------------------------------------
// Shareable Group Orders APIs
// -----------------------------------------------------------------------------
export async function createGroupOrder(
  token: string,
  restaurantId: string,
  title = 'Group Order'
): Promise<GroupOrderRecord> {
  const res = await fetch(`${API_BASE}/api/v1/group-orders`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ restaurant_id: restaurantId, title }),
  });
  return handleJson(res);
}

export async function listGroupOrders(
  token: string
): Promise<{ group_orders: GroupOrderRecord[] }> {
  const res = await fetch(`${API_BASE}/api/v1/group-orders`, {
    headers: headers(token),
  });
  return handleJson(res);
}

export async function getGroupOrder(
  shareCode: string,
  token?: string | null
): Promise<GroupOrderRecord> {
  const res = await fetch(`${API_BASE}/api/v1/group-orders/${encodeURIComponent(shareCode)}`, {
    headers: token ? headers(token) : { 'Content-Type': 'application/json' },
  });
  return handleJson(res);
}

export async function addGroupOrderItem(
  shareCode: string,
  participantName: string,
  dishId: string,
  quantity = 1
): Promise<GroupOrderRecord> {
  const res = await fetch(
    `${API_BASE}/api/v1/group-orders/${encodeURIComponent(shareCode)}/items`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        participant_name: participantName,
        dish_id: dishId,
        quantity,
      }),
    }
  );
  return handleJson(res);
}

export async function removeGroupOrderItem(
  shareCode: string,
  itemId: string
): Promise<GroupOrderRecord> {
  const res = await fetch(
    `${API_BASE}/api/v1/group-orders/${encodeURIComponent(shareCode)}/items/${encodeURIComponent(
      itemId
    )}`,
    { method: 'DELETE' }
  );
  return handleJson(res);
}

export async function importGroupOrderToCart(
  token: string,
  shareCode: string
): Promise<{ group_order_id: string; share_code: string; status: string; cart: CartState }> {
  const res = await fetch(
    `${API_BASE}/api/v1/group-orders/${encodeURIComponent(shareCode)}/import-to-cart`,
    {
      method: 'POST',
      headers: headers(token),
    }
  );
  return handleJson(res);
}

export async function cancelGroupOrder(
  token: string,
  shareCode: string
): Promise<GroupOrderRecord> {
  const res = await fetch(
    `${API_BASE}/api/v1/group-orders/${encodeURIComponent(shareCode)}/cancel`,
    {
      method: 'POST',
      headers: headers(token),
    }
  );
  return handleJson(res);
}

/**
 * Phase 8 Hardened SSE: Uses authenticated fetch() with `Authorization: Bearer`
 * header instead of EventSource(?token=...) so long-lived bearer credentials
 * NEVER appear in URL query strings, browser history, or proxy access logs.
 */
export function subscribeOrderStream(
  token: string,
  orderId: string,
  onOrderUpdate: (order: OrderRecord) => void
): () => void {
  const controller = new AbortController();

  (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/orders/${orderId}/stream`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
      });
      if (!res.ok || !res.body) return;

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!controller.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() || '';
        for (const chunk of chunks) {
          const lines = chunk.split('\n');
          let eventName = 'message';
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
          }
          if (eventName === 'status' && dataStr) {
            try {
              onOrderUpdate(JSON.parse(dataStr) as OrderRecord);
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
      }
    } catch {
      // Abort or transient disconnect — caller cleans up on unmount/status change
    }
  })();

  return () => controller.abort();
}

export async function streamChat(
  token: string,
  message: string,
  conversationId: string | null,
  callbacks: {
    onMeta: (conversationId: string) => void;
    onText: (delta: string) => void;
    onToolStart: (entry: ToolTraceEntry) => void;
    onToolResult: (entry: ToolTraceEntry) => void;
    onCartUpdated: (cart: CartState) => void;
    onServiceNotice?: (notice: { title: string; message: string; retryable?: boolean }) => void;
    onDone: (meta: { provider: string; latency_ms: number; tool_calls_count: number }) => void;
  },
  apiKeys?: ClientApiKeys
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/v1/chat`, {
    method: 'POST',
    headers: headers(token, apiKeys ?? loadClientApiKeys()),
    body: JSON.stringify({ message, conversation_id: conversationId }),
  });
  if (!res.ok || !res.body) {
    throw new Error(`Chat stream failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';

    for (const chunk of chunks) {
      const lines = chunk.split('\n');
      let eventName = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      const data = JSON.parse(dataStr);
      if (eventName === 'meta') callbacks.onMeta(data.conversation_id);
      else if (eventName === 'text') callbacks.onText(data.delta || '');
      else if (eventName === 'tool_start') {
        callbacks.onToolStart({
          id: data.id,
          name: data.name,
          arguments: data.arguments || {},
          status: 'running',
        });
      } else if (eventName === 'tool_result') {
        callbacks.onToolResult({
          id: data.id,
          name: data.name,
          arguments: data.arguments || {},
          result: data.result,
          guardrail_blocked: data.guardrail_blocked,
          latency_ms: data.latency_ms,
          status: data.guardrail_blocked ? 'blocked' : 'done',
        });
      } else if (eventName === 'cart_updated') callbacks.onCartUpdated(data as CartState);
      else if (eventName === 'service_notice') callbacks.onServiceNotice?.(data);
      else if (eventName === 'done') callbacks.onDone(data);
    }
  }
}

export type { ChatMessage };

