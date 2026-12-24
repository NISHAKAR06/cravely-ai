import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  KeyRound,
  Loader2,
  LogOut,
  Menu,
  Minus,
  PackageCheck,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Terminal,
  Trash2,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import * as api from './api';
import { ApiKeysModal } from './components/ApiKeysModal';
import { BrandMark } from './components/BrandMark';
import { ChatHistoryView } from './components/history/ChatHistoryView';
import { LandingPage } from './components/landing/LandingPage';
import { Sidebar } from './components/layout/Sidebar';
import { OrdersView } from './components/orders/OrdersView';
import { ProfileView } from './components/profile/ProfileView';
import { RestaurantsView } from './components/restaurants/RestaurantsView';
import { SimpleMarkdown } from './components/SimpleMarkdown';
import {
  authTabToPath,
  getSafeNextPath,
  isAppPath,
  navigateTo,
  navPageToPath,
  normalizePath,
  pathToAuthTab,
  pathToNavPage,
} from './utils/router';
import type {
  CartState,
  ChatMessage,
  NavPage,
  OrderPreview,
  OrderRecord,
  ToolTraceEntry,
  UserProfile,
} from './types';

const ALLERGEN_OPTIONS = ['peanut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish', 'tree_nut'];
const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ORDER_STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

const QUICK_PROMPTS = [
  'Order something spicy under ₹300 that arrives in 30 min, no peanuts',
  '300 ke andar kuch spicy veg mangwa de',
  'I want prawn curry',
  'Order 10 paneer biryanis for the office',
  'What is in my cart?',
];

const CHAT_MESSAGES_KEY = 'twiggy_chat_messages';
const PROFILE_CACHE_KEY = 'twiggy_profile_cache';
const ORDERS_CACHE_KEY = 'twiggy_orders_cache';
const CART_CACHE_KEY = 'twiggy_cart_cache';
const ACTIVE_PAGE_KEY = 'twiggy_active_page';

function loadCachedProfile(): UserProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_CACHE_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

function loadCachedOrders(): OrderRecord[] {
  try {
    const raw = localStorage.getItem(ORDERS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OrderRecord[]) : [];
  } catch {
    return [];
  }
}

function loadCachedCart(): CartState | null {
  try {
    const raw = localStorage.getItem(CART_CACHE_KEY);
    return raw ? (JSON.parse(raw) as CartState) : null;
  } catch {
    return null;
  }
}

function loadActivePage(): NavPage {
  try {
    const raw = localStorage.getItem(ACTIVE_PAGE_KEY) as NavPage | null;
    if (raw && ['chat', 'history', 'home', 'restaurants', 'orders', 'favourites', 'profile'].includes(raw)) {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'chat';
}

function loadSavedMessages(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(CHAT_MESSAGES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Never restore blank/empty assistant placeholder bubbles
    return parsed.filter(
      (m: ChatMessage) =>
        m.role === 'user' || Boolean(m.content?.trim()) || Boolean(m.order_status) || Boolean(m.service_notice)
    );
  } catch {
    return [];
  }
}

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('twiggy_token'));
  const [profile, setProfile] = useState<UserProfile | null>(() =>
    localStorage.getItem('twiggy_token') ? loadCachedProfile() : null
  );
  const [profileLoading, setProfileLoading] = useState<boolean>(() =>
    Boolean(localStorage.getItem('twiggy_token') && !loadCachedProfile())
  );
  const [cart, setCart] = useState<CartState | null>(() =>
    localStorage.getItem('twiggy_token') ? loadCachedCart() : null
  );
  const [orders, setOrders] = useState<OrderRecord[]>(() =>
    localStorage.getItem('twiggy_token') ? loadCachedOrders() : []
  );
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(() => {
    if (!localStorage.getItem('twiggy_token')) return null;
    const cached = loadCachedOrders();
    return cached.length > 0 && cached[0].status !== 'CANCELLED' ? cached[0] : null;
  });
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    localStorage.getItem('twiggy_token') ? loadSavedMessages() : []
  );
  const [conversationId, setConversationId] = useState<string | null>(() =>
    localStorage.getItem('twiggy_conversation_id')
  );
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const announcedStatusesRef = useRef<Set<string>>(new Set());
  // Only orders initiated from Genie Chat post live status cards inside the chat thread.
  const chatOrderIdsRef = useRef<Set<string>>(new Set());
  const actionInFlightRef = useRef(false);

  // Modals & Navigation (URL-synced via History API)
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? normalizePath(window.location.pathname) : '/'
  );
  const [activePage, setActivePage] = useState<NavPage>(() => {
    if (typeof window !== 'undefined') {
      const fromUrl = pathToNavPage(window.location.pathname);
      if (fromUrl) return fromUrl;
    }
    return loadActivePage();
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showApiKeysModal, setShowApiKeysModal] = useState(false);
  const [clientApiKeys, setClientApiKeys] = useState<api.ClientApiKeys>(() =>
    api.loadClientApiKeys()
  );
  const [mcpToken, setMcpToken] = useState<string | null>(null);
  const [mcpTokenExpiresAt, setMcpTokenExpiresAt] = useState<string | null>(null);
  const [mcpTokenLoading, setMcpTokenLoading] = useState(false);
  const [mcpTokenError, setMcpTokenError] = useState<string | null>(null);
  const [mcpCopied, setMcpCopied] = useState<'token' | 'config' | null>(null);
  const [authTab, setAuthTab] = useState<'sandbox' | 'login' | 'signup'>(() => {
    if (typeof window !== 'undefined') {
      return pathToAuthTab(window.location.pathname) ?? 'login';
    }
    return 'login';
  });
  const [authLoading, setAuthLoading] = useState(false);
  const [authForm, setAuthForm] = useState({
    name: '',
    email: '',
    password: '',
    city: 'Bengaluru',
    address_line: '',
    diet: 'veg',
    allergens: ['peanut'] as string[],
    budget: 500,
  });

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!token) return;
    try {
      localStorage.setItem(ORDERS_CACHE_KEY, JSON.stringify(orders.slice(0, 30)));
    } catch {
      // ignore
    }
  }, [orders, token]);

  useEffect(() => {
    if (!token || !cart) return;
    try {
      localStorage.setItem(CART_CACHE_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart, token]);

  useEffect(() => {
    if (!token) return;
    try {
      localStorage.setItem(CHAT_MESSAGES_KEY, JSON.stringify(messages.slice(-60)));
    } catch {
      // ignore storage quota errors
    }
  }, [messages, token]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_PAGE_KEY, activePage);
    } catch {
      // ignore
    }
  }, [activePage]);

  // Listen to browser Back/Forward navigation
  useEffect(() => {
    const onPopState = () => {
      const next = normalizePath(window.location.pathname);
      setPathname(next);
      const tabFromUrl = pathToAuthTab(next);
      if (tabFromUrl) setAuthTab(tabFromUrl);
      const pageFromUrl = pathToNavPage(next);
      if (pageFromUrl) setActivePage(pageFromUrl);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Auth route guard: redirect cleanly between Landing (/), Auth (/login|/signup|/sandbox), and Studio (/app/*)
  useEffect(() => {
    if (token) {
      const pageFromUrl = pathToNavPage(pathname);
      if (pageFromUrl) {
        if (pathname === '/app') {
          navigateTo('/app/chat', true);
        } else if (activePage !== pageFromUrl) {
          setActivePage(pageFromUrl);
        }
      } else {
        const dest = getSafeNextPath() || navPageToPath(activePage);
        navigateTo(dest, true);
      }
    } else {
      if (isAppPath(pathname)) {
        const nextQuery = `?next=${encodeURIComponent(pathname)}`;
        navigateTo(`/login${nextQuery}`, true);
      } else if (pathname !== '/' && !pathToAuthTab(pathname)) {
        navigateTo('/', true);
      }
    }
  }, [token, pathname]);

  const goToPage = (page: NavPage, replace = false) => {
    setActivePage(page);
    navigateTo(navPageToPath(page), replace);
  };

  const goToAuthTab = (tab: 'sandbox' | 'login' | 'signup') => {
    setErrorBanner(null);
    setAuthTab(tab);
    navigateTo(authTabToPath(tab));
  };

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    if (!profile) setProfileLoading(true);
    (async () => {
      try {
        const [p, c, o] = await Promise.all([
          api.getProfile(token),
          api.getCart(token),
          api.listOrders(token),
        ]);
        if (cancelled) return;
        setProfile(p);
        try {
          localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(p));
        } catch {
          // ignore
        }
        setCart(c);
        setOrders(o.orders);
        if (o.orders.length > 0 && o.orders[0].status !== 'CANCELLED') {
          setActiveOrder(o.orders[0]);
        }
        const savedConvId = localStorage.getItem('twiggy_conversation_id');
        if (savedConvId && loadSavedMessages().length === 0) {
          try {
            const hist = await api.getConversationMessages(token, savedConvId);
            if (!cancelled && hist.messages?.length) {
              setMessages(hist.messages);
              setConversationId(savedConvId);
            }
          } catch {
            localStorage.removeItem('twiggy_conversation_id');
          }
        }
      } catch (err) {
        if (!cancelled && err instanceof api.ApiError && err.status === 401) {
          localStorage.removeItem('twiggy_token');
          localStorage.removeItem(PROFILE_CACHE_KEY);
          setToken(null);
        }
      } finally {
        if (!cancelled) setProfileLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const formatOrderStatusMessage = (order: OrderRecord): string => {
    const rest = order.restaurant_name;
    const shortId = order.order_id.slice(0, 12);
    switch (order.status) {
      case 'ACCEPTED':
        return `Order accepted — ${rest} confirmed your order (${shortId}) and is getting started.`;
      case 'PREPARING':
        return `Preparing your food — ${rest} is cooking your order (${shortId}) now.`;
      case 'OUT_FOR_DELIVERY':
        return `Out for delivery — your order from ${rest} is on the way (ETA ~${order.eta_minutes} min).`;
      case 'DELIVERED':
        return `Successfully delivered — your order from ${rest} (₹${order.total_inr}) has arrived. Enjoy your meal.`;
      case 'CANCELLED':
        return `Order cancelled — your order from ${rest} (${shortId}) has been cancelled.`;
      default:
        return `Order ${shortId} status updated to ${order.status}.`;
    }
  };

  const announceOrderStatusOnce = (order: OrderRecord) => {
    // Only show status cards inside Genie Chat for orders placed via Chat
    if (!chatOrderIdsRef.current.has(order.order_id)) return;
    const key = `${order.order_id}:${order.status}`;
    if (announcedStatusesRef.current.has(key)) return;
    announcedStatusesRef.current.add(key);

    const statusPayload = {
      order_id: order.order_id,
      restaurant_name: order.restaurant_name,
      status: order.status,
      total_inr: order.total_inr,
      eta_minutes: order.eta_minutes,
    };
    const nextContent = formatOrderStatusMessage(order);

    // Update the SINGLE live order card in place instead of stacking box-by-box
    setMessages((prev) => {
      const existingIdx = prev.findIndex(
        (m) => m.order_status?.order_id === order.order_id
      );
      if (existingIdx !== -1) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          content: nextContent,
          order_status: statusPayload,
        };
        return next;
      }
      return [
        ...prev,
        {
          id: `sys_${order.order_id}`,
          role: 'assistant',
          content: nextContent,
          order_status: statusPayload,
        },
      ];
    });
  };

  const shortIdLabel = (rawId: string, prefix: 'ord_' | 'cfm_') =>
    `#${rawId.replace(new RegExp(`^${prefix}`), '').slice(0, 6).toUpperCase()}`;

  const renderOrderStatusCard = (data: NonNullable<ChatMessage['order_status']>) => {
    const shortId = shortIdLabel(data.order_id, 'ord_');
    const stepIdx = ORDER_STEPS.indexOf(data.status);
    const isCancelled = data.status === 'CANCELLED';
    const isDelivered = data.status === 'DELIVERED';

    const meta = (() => {
      switch (data.status) {
        case 'PLACED':
          return {
            title: 'Order placed',
            subtitle: `Sent to ${data.restaurant_name} · ₹${data.total_inr} · ETA ~${data.eta_minutes} min.`,
            Icon: CheckCircle2,
            accent: 'text-[#0d55d4] bg-[#0d55d4]/10 border-[#74a4e4]/40',
          };
        case 'ACCEPTED':
          return {
            title: 'Order accepted',
            subtitle: `${data.restaurant_name} confirmed your order and is getting started.`,
            Icon: CheckCircle2,
            accent: 'text-[#0d55d4] bg-[#0d55d4]/10 border-[#74a4e4]/40',
          };
        case 'PREPARING':
          return {
            title: 'Preparing your food',
            subtitle: `${data.restaurant_name} is cooking your order now.`,
            Icon: ChefHat,
            accent: 'text-[#07327c] bg-[#f0f4f9] border-[#74a4e4]/40',
          };
        case 'OUT_FOR_DELIVERY':
          return {
            title: 'Out for delivery',
            subtitle: `On the way from ${data.restaurant_name} · ETA ~${data.eta_minutes} min.`,
            Icon: Truck,
            accent: 'text-[#0d55d4] bg-[#0d55d4]/10 border-[#74a4e4]/50',
          };
        case 'DELIVERED':
          return {
            title: 'Successfully delivered',
            subtitle: `Your order from ${data.restaurant_name} (₹${data.total_inr}) has arrived.`,
            Icon: PackageCheck,
            accent: 'text-emerald-700 bg-emerald-50 border-emerald-200',
          };
        case 'CANCELLED':
          return {
            title: 'Order cancelled',
            subtitle: `Your order from ${data.restaurant_name} has been cancelled.`,
            Icon: XCircle,
            accent: 'text-[#b3261e] bg-red-50 border-red-200',
          };
        default:
          return {
            title: data.status,
            subtitle: data.restaurant_name,
            Icon: Clock,
            accent: 'text-[#5f6368] bg-[#f0f4f9] border-[#e0e3e7]',
          };
      }
    })();

    const StatusIcon = meta.Icon;

    return (
      <div className="w-full max-w-md rounded-2xl border border-[#e0e3e7] bg-[#f8fafd] p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <div
            className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 ${meta.accent}`}
          >
            <StatusIcon className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#1f1f1f]">{meta.title}</span>
              <span
                title={data.order_id}
                className="px-2 py-0.5 rounded-full bg-white border border-[#e0e3e7] text-[10px] font-mono font-medium text-[#5f6368]"
              >
                {shortId}
              </span>
            </div>
            <p className="text-xs text-[#5f6368] mt-0.5 leading-relaxed">{meta.subtitle}</p>
          </div>
        </div>

        {/* Sleek horizontal progress stepper */}
        {!isCancelled && (
          <div className="mt-3.5 flex items-center gap-1.5">
            {ORDER_STEPS.map((s, idx) => {
              const active = idx <= stepIdx;
              return (
                <div
                  key={s}
                  title={s.replace(/_/g, ' ')}
                  className={`h-1.5 flex-1 rounded-full transition-all duration-500 ${
                    active
                      ? isDelivered
                        ? 'bg-emerald-500'
                        : 'bg-[#0d55d4]'
                      : 'bg-[#e0e3e7]'
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>
    );
  };

  useEffect(() => {
    if (!token || !activeOrder) return;
    if (activeOrder.status === 'DELIVERED' || activeOrder.status === 'CANCELLED') return;
    const unsubscribe = api.subscribeOrderStream(token, activeOrder.order_id, (updated) => {
      setActiveOrder(updated);
      setOrders((prev) => prev.map((o) => (o.order_id === updated.order_id ? updated : o)));
      announceOrderStatusOnce(updated);
    });
    return unsubscribe;
  }, [token, activeOrder?.order_id, activeOrder?.status]);

  const persistToken = (newToken: string, initialUser?: UserProfile) => {
    localStorage.setItem('twiggy_token', newToken);
    localStorage.removeItem('twiggy_conversation_id');
    localStorage.removeItem(CHAT_MESSAGES_KEY);
    localStorage.removeItem(ORDERS_CACHE_KEY);
    localStorage.removeItem(CART_CACHE_KEY);
    if (initialUser) {
      try {
        localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(initialUser));
      } catch {
        // ignore
      }
      setProfile(initialUser);
      setProfileLoading(false);
    } else {
      localStorage.removeItem(PROFILE_CACHE_KEY);
      setProfile(null);
      setProfileLoading(true);
    }
    setToken(newToken);
    setOrders([]);
    setCart(null);
    setActiveOrder(null);
    setMessages([]);
    setConversationId(null);
    setPreview(null);
    setPreviewNotice(null);
    setErrorBanner(null);
    announcedStatusesRef.current.clear();
    const dest = getSafeNextPath() || '/app/chat';
    const destPage = pathToNavPage(dest) ?? 'chat';
    setActivePage(destPage);
    navigateTo(dest, true);
  };

  const handleSandboxStart = async () => {
    if (authLoading) return;
    setErrorBanner(null);
    const budget = Number(authForm.budget);
    if (!Number.isInteger(budget) || budget < 50 || budget > 100000) {
      setErrorBanner('Default budget must be a whole number between ₹50 and ₹100,000.');
      return;
    }
    setAuthLoading(true);
    try {
      const { token: newTok } = await api.createDemoEvalToken({
        diet: authForm.diet,
        allergens: authForm.allergens,
        city: authForm.city,
        budget,
      });
      persistToken(newTok);
    } catch (e) {
      setErrorBanner((e as Error).message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authLoading) return;
    setErrorBanner(null);
    setAuthLoading(true);
    try {
      if (authTab === 'login') {
        const res = await api.login(authForm.email, authForm.password);
        persistToken(res.token, res.user);
      } else {
        const res = await api.signup({
          name: authForm.name,
          email: authForm.email,
          password: authForm.password,
          city: authForm.city,
          address_line: authForm.address_line,
          diet: authForm.diet,
          allergens: authForm.allergens,
          default_budget_inr: authForm.budget,
        });
        persistToken(res.token, res.user);
      }
    } catch (err) {
      setErrorBanner((err as Error).message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('twiggy_token');
    localStorage.removeItem('twiggy_conversation_id');
    localStorage.removeItem(CHAT_MESSAGES_KEY);
    localStorage.removeItem(PROFILE_CACHE_KEY);
    localStorage.removeItem(ORDERS_CACHE_KEY);
    localStorage.removeItem(CART_CACHE_KEY);
    localStorage.removeItem(ACTIVE_PAGE_KEY);
    setToken(null);
    setProfile(null);
    setActivePage('chat');
    setCart(null);
    setOrders([]);
    setActiveOrder(null);
    setPreview(null);
    setPreviewNotice(null);
    setMessages([]);
    setConversationId(null);
    announcedStatusesRef.current.clear();
    chatOrderIdsRef.current.clear();
    navigateTo('/', true);
  };

  const sendMessage = async (text: string, options?: { freshChat?: boolean }) => {
    if (!token || !text.trim() || sending) return;
    setErrorBanner(null);
    const trimmed = text.trim();
    const isFresh = Boolean(options?.freshChat);
    const targetConversationId = isFresh ? null : conversationId;
    setInput('');
    setSending(true);

    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', content: trimmed };
    const assistantId = `a_${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      tool_calls: [],
    };
    if (isFresh) {
      localStorage.removeItem('twiggy_conversation_id');
      localStorage.removeItem(CHAT_MESSAGES_KEY);
      setConversationId(null);
      setPreview(null);
      setPreviewNotice(null);
      setMessages([userMsg, assistantMsg]);
    } else {
      setMessages((prev) => [...prev, userMsg, assistantMsg]);
    }

    try {
      await api.streamChat(
        token,
        trimmed,
        targetConversationId,
        {
          onMeta: (cid) => {
            setConversationId(cid);
            localStorage.setItem('twiggy_conversation_id', cid);
          },
          onText: (delta) =>
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + delta } : m))
            ),
          onToolStart: (entry) =>
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, tool_calls: [...(m.tool_calls || []), entry] }
                  : m
              )
            ),
          onToolResult: (entry) =>
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      tool_calls: (m.tool_calls || []).map((tc) =>
                        tc.id === entry.id ? entry : tc
                      ),
                    }
                  : m
              )
            ),
          onCartUpdated: (updated) => {
            setCart(updated);
            setPreview(null);
          },
          onServiceNotice: (notice) =>
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      service_notice: { ...notice, retry_prompt: trimmed },
                    }
                  : m
              )
            ),
          onDone: (meta) =>
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, provider: meta.provider, latency_ms: meta.latency_ms }
                  : m
              )
            ),
        },
        clientApiKeys
      );
      const [c, o] = await Promise.all([api.getCart(token), api.listOrders(token)]);
      setCart(c);
      setOrders(o.orders);
      if (o.orders.length > 0) {
        const newest = o.orders[0];
        if (!['DELIVERED', 'CANCELLED'].includes(newest.status)) {
          chatOrderIdsRef.current.add(newest.order_id);
        }
        setActiveOrder(newest);
      }

      // Safety net: never leave a completely blank assistant bubble
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId && !m.content.trim() && !m.order_status && !m.service_notice
            ? {
                ...m,
                service_notice: {
                  title: 'Genie is briefly busy',
                  message:
                    "We couldn't get a response right now. Your cart and chat are safe — try again in a moment.",
                  retryable: true,
                  retry_prompt: trimmed,
                },
              }
            : m
        )
      );
    } catch {
      // Never dump raw HTTP 500 banners or leave a blank icon — render clean inline retry card
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId && !m.content.trim()
            ? {
                ...m,
                service_notice: {
                  title: 'Unable to reach Genie',
                  message:
                    'Connection was interrupted or the server is temporarily unavailable. Your cart is safe.',
                  retryable: true,
                  retry_prompt: trimmed,
                },
              }
            : m
        )
      );
    } finally {
      setSending(false);
    }
  };

  const isSidePanelLocked = sending || cartBusy;

  const handleQtyChange = async (dishId: string, nextQty: number) => {
    if (!token || isSidePanelLocked || actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setErrorBanner(null);
    setCartBusy(true);
    try {
      const updated = await api.updateCartQty(token, dishId, nextQty);
      setCart(updated);
      if (preview) {
        setPreview(null);
        setPreviewNotice('Cart updated — previous preview invalidated. Click Preview Order again.');
      }
    } catch (err) {
      setErrorBanner((err as Error).message);
    } finally {
      actionInFlightRef.current = false;
      setCartBusy(false);
    }
  };

  const handlePreview = async () => {
    if (!token || isSidePanelLocked || actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setErrorBanner(null);
    setPreviewNotice(null);
    setHighValueAck(false);
    setCartBusy(true);
    try {
      const p = await api.previewOrder(token, false);
      setPreview(p);
    } catch (err) {
      setErrorBanner((err as Error).message);
    } finally {
      actionInFlightRef.current = false;
      setCartBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!token || !preview || isSidePanelLocked || actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    setErrorBanner(null);
    setPreviewNotice(null);
    setCartBusy(true);
    try {
      const placed = await api.placeOrder(token, preview.confirmation_id, highValueAck);
      // Only push status cards into Genie Chat if the user placed this order from the Chat view
      if (activePage === 'chat') {
        chatOrderIdsRef.current.add(placed.order_id);
      }
      setActiveOrder(placed);
      setOrders((prev) => [placed, ...prev]);
      announceOrderStatusOnce(placed);
      setPreview(null);
      setCart({
        empty: true,
        restaurant: null,
        items: [],
        subtotal_inr: 0,
        delivery_fee_inr: 0,
        tax_inr: 0,
        total_inr: 0,
        eta_minutes: null,
        exceeds_default_budget: false,
        requires_high_value_confirmation: false,
        high_value_threshold_inr: 2000,
        warnings: [],
      });
    } catch (err) {
      setErrorBanner((err as Error).message);
    } finally {
      actionInFlightRef.current = false;
      setCartBusy(false);
    }
  };

  const handleGenerateMcpToken = async () => {
    if (!token || mcpTokenLoading) return;
    setMcpTokenLoading(true);
    setMcpTokenError(null);
    try {
      const res = await api.issueMcpToken(token);
      setMcpToken(res.token);
      setMcpTokenExpiresAt(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString());
    } catch (err) {
      setMcpTokenError((err as Error).message);
    } finally {
      setMcpTokenLoading(false);
    }
  };

  const toggleAllergen = (a: string) => {
    setAuthForm((prev) => ({
      ...prev,
      allergens: prev.allergens.includes(a)
        ? prev.allergens.filter((x) => x !== a)
        : [...prev.allergens, a],
    }));
  };

  // ---------------------------------------------------------------------------
  // PUBLIC LANDING PAGE (/) & AUTH ROUTES (/login, /signup, /sandbox)
  // ---------------------------------------------------------------------------
  if (!token) {
    if (pathname === '/') {
      return <LandingPage onNavigateAuth={(tab) => goToAuthTab(tab)} />;
    }

    return (
      <div className="min-h-screen bg-white flex flex-col">
        {/* Sticky minimal light nav */}
        <header className="h-16 px-6 max-w-[1440px] w-full mx-auto flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <BrandMark />
            <span className="text-[17px] font-semibold tracking-tight text-[#1f1f1f]">
              Cravely AI <span className="font-normal text-[#5f6368]">· Twiggy Genie</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="px-3.5 py-2 rounded-full text-xs font-medium text-[#5f6368] hover:text-[#1f1f1f] hover:bg-[#f0f4f9] transition cursor-pointer"
          >
            Back to Home
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center px-6 py-10">
          <div className="w-full max-w-[460px]">
            <div className="text-center mb-8">
              <h1 className="text-[32px] font-semibold tracking-tight text-[#1f1f1f] leading-[1.25]">
                Order food with{' '}
                <span className="bg-gradient-to-r from-[#0d55d4] to-[#74a4e4] bg-clip-text text-transparent">
                  Genie
                </span>
              </h1>
              <p className="mt-2 text-sm text-[#5f6368]">
                MCP-powered AI ordering with deterministic diet, allergen, and budget safety.
              </p>
            </div>

            <div className="rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] p-6 shadow-sm">
              <div className="flex gap-1 p-1 rounded-full bg-[#f0f4f9] border border-[#e0e3e7]">
                {(['sandbox', 'login', 'signup'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => goToAuthTab(tab)}
                    className={`flex-1 py-2 text-xs font-medium rounded-full transition cursor-pointer ${
                      authTab === tab
                        ? 'bg-white text-[#07327c] shadow-sm border border-[#e0e3e7]'
                        : 'text-[#5f6368] hover:text-[#1f1f1f]'
                    }`}
                  >
                    {tab === 'sandbox'
                      ? 'Instant Profile'
                      : tab === 'login'
                        ? 'Sign In'
                        : 'Create Account'}
                  </button>
                ))}
              </div>

              {errorBanner && (
                <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-[#b3261e] flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {errorBanner}
                </div>
              )}

              {authTab === 'sandbox' ? (
                <div className="mt-5 space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="text-xs font-medium text-[#5f6368] space-y-1.5">
                      <span>Diet</span>
                      <select
                        id="sandbox-diet"
                        name="diet"
                        value={authForm.diet}
                        onChange={(e) => setAuthForm({ ...authForm, diet: e.target.value })}
                        className="w-full rounded-xl bg-white border border-[#e0e3e7] px-3 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4] focus:ring-2 focus:ring-[#74a4e4]/30"
                      >
                        <option value="veg">Vegetarian</option>
                        <option value="jain">Jain</option>
                        <option value="eggetarian">Eggetarian</option>
                        <option value="nonveg">Non-Veg</option>
                      </select>
                    </label>
                    <label className="text-xs font-medium text-[#5f6368] space-y-1.5">
                      <span>City</span>
                      <select
                        id="sandbox-city"
                        name="city"
                        value={authForm.city}
                        onChange={(e) => setAuthForm({ ...authForm, city: e.target.value })}
                        className="w-full rounded-xl bg-white border border-[#e0e3e7] px-3 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4] focus:ring-2 focus:ring-[#74a4e4]/30"
                      >
                        {CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div>
                    <span className="text-xs font-medium text-[#5f6368] block mb-2">
                      Allergen Shield
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {ALLERGEN_OPTIONS.map((a) => {
                        const active = authForm.allergens.includes(a);
                        return (
                          <button
                            key={a}
                            type="button"
                            onClick={() => toggleAllergen(a)}
                            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer ${
                              active
                                ? 'bg-[#0d55d4]/10 border-[#0d55d4]/40 text-[#07327c]'
                                : 'bg-white border-[#e0e3e7] text-[#5f6368] hover:bg-[#f0f4f9] hover:text-[#1f1f1f]'
                            }`}
                          >
                            {active ? '✓ ' : ''}
                            {a.replace('_', ' ')}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="text-xs font-medium text-[#5f6368] space-y-1.5 block">
                    <span>Default Budget (₹50 – ₹100,000)</span>
                    <input
                      id="default-budget"
                      name="budget"
                      type="number"
                      min={50}
                      max={100000}
                      step={50}
                      value={authForm.budget}
                      onChange={(e) => setAuthForm({ ...authForm, budget: Number(e.target.value) })}
                      className="w-full rounded-xl bg-white border border-[#e0e3e7] px-3 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4] focus:ring-2 focus:ring-[#74a4e4]/30"
                    />
                  </label>

                  <button
                    onClick={handleSandboxStart}
                    disabled={authLoading}
                    className="w-full mt-1 py-3 rounded-full bg-[#0d55d4] hover:bg-[#07327c] disabled:opacity-60 font-medium text-sm text-white shadow-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:cursor-not-allowed"
                  >
                    {authLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                    {authLoading ? 'Launching Genie Studio…' : 'Launch Genie Studio'}
                  </button>
                  <p className="text-[11px] text-center text-[#828485]">
                    Starts a private guest session with your chosen preferences.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleAuthSubmit} className="mt-5 space-y-3">
                  {authTab === 'signup' && (
                    <>
                      <input
                        required
                        id="signup-name"
                        name="name"
                        placeholder="Full name"
                        value={authForm.name}
                        onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                        className="w-full rounded-xl bg-white border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4] focus:ring-2 focus:ring-[#74a4e4]/30"
                      />
                      <input
                        required
                        id="signup-address"
                        name="address_line"
                        placeholder="Delivery address"
                        value={authForm.address_line}
                        onChange={(e) => setAuthForm({ ...authForm, address_line: e.target.value })}
                        className="w-full rounded-xl bg-white border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4] focus:ring-2 focus:ring-[#74a4e4]/30"
                      />
                    </>
                  )}
                  <input
                    required
                    id="auth-email"
                    name="email"
                    type="email"
                    placeholder="Email address"
                    value={authForm.email}
                    onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                    className="w-full rounded-xl bg-white border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4] focus:ring-2 focus:ring-[#74a4e4]/30"
                  />
                  <input
                    required
                    id="auth-password"
                    name="password"
                    type="password"
                    minLength={8}
                    placeholder="Password (min 8 characters)"
                    value={authForm.password}
                    onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                    className="w-full rounded-xl bg-white border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4] focus:ring-2 focus:ring-[#74a4e4]/30"
                  />
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full py-3 rounded-full bg-[#0d55d4] hover:bg-[#07327c] disabled:opacity-60 font-medium text-sm text-white shadow-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:cursor-not-allowed"
                  >
                    {authLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                    {authLoading
                      ? authTab === 'login'
                        ? 'Signing In…'
                        : 'Creating Account…'
                      : authTab === 'login'
                        ? 'Sign In'
                        : 'Create Account'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // AUTHENTICATED GENIE STUDIO
  // ---------------------------------------------------------------------------
  return (
    <div className="h-screen bg-white flex flex-col overflow-hidden">
      {/* Sticky Minimal Light Top Bar */}
      <header className="h-16 border-b border-[#e0e3e7] bg-white/95 backdrop-blur-sm px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="md:hidden p-2 rounded-full hover:bg-[#f0f4f9] text-[#5f6368] cursor-pointer"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="md:hidden">
            <BrandMark size="sm" />
          </div>
          <h1 className="text-[16px] font-semibold tracking-tight text-[#1f1f1f] leading-tight">
            Cravely AI <span className="font-normal text-[#5f6368]">· Twiggy Genie</span>
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {profile && (
            <button
              type="button"
              onClick={() => goToPage('profile')}
              title="Edit profile & safety preferences"
              className="hidden lg:flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#f0f4f9] hover:bg-[#e8eef7] border border-[#e0e3e7] text-xs transition cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#0d55d4]" />
              <span className="uppercase font-semibold text-[#07327c]">{profile.diet}</span>
              <span className="text-[#b7b9bc]">·</span>
              <span className="text-[#1f1f1f]">{profile.city}</span>
              {profile.allergens.length > 0 && (
                <>
                  <span className="text-[#b7b9bc]">·</span>
                  <span className="text-[#5f6368]">No {profile.allergens.join(', ')}</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setRightPanelOpen(true)}
            className="xl:hidden relative flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f0f4f9] hover:bg-[#e8eef7] border border-[#e0e3e7] text-xs font-medium text-[#1f1f1f] transition cursor-pointer"
            aria-label="Open cart and order tracker"
          >
            <ShoppingBag className="h-3.5 w-3.5 text-[#0d55d4]" />
            <span className="hidden sm:inline">Cart</span>
            {cart && !cart.empty && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#0d55d4] text-white text-[10px] font-semibold leading-none">
                {cart.items.reduce((sum, i) => sum + i.quantity, 0)}
              </span>
            )}
          </button>

          <button
            onClick={() => setShowApiKeysModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#f0f4f9] hover:bg-[#e8eef7] border border-[#e0e3e7] text-xs font-medium text-[#1f1f1f] transition cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5 text-[#5f6368]" />
            API Keys
            <span
              className={`h-2 w-2 rounded-full ${
                api.hasAnyClientApiKey(clientApiKeys) ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
              title={
                api.hasAnyClientApiKey(clientApiKeys)
                  ? 'API key configured in browser'
                  : 'No browser API key set'
              }
            />
          </button>

          <button
            onClick={() => setShowProfileModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#f0f4f9] hover:bg-[#e8eef7] border border-[#e0e3e7] text-xs font-medium text-[#1f1f1f] transition cursor-pointer"
          >
            <Terminal className="h-3.5 w-3.5 text-[#0d55d4]" />
            MCP Token
          </button>

          <button
            onClick={handleLogout}
            className="p-2 rounded-full hover:bg-[#f0f4f9] text-[#5f6368] hover:text-[#1f1f1f] transition cursor-pointer"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main 3-Pane Workspace: Sidebar + Active View + Live Cart */}
      <div className="flex-1 flex overflow-hidden">
        <Sidebar
          activePage={activePage}
          onNavigate={(page) => goToPage(page)}
          onNewChat={() => {
            localStorage.removeItem('twiggy_conversation_id');
            localStorage.removeItem(CHAT_MESSAGES_KEY);
            setMessages([]);
            setConversationId(null);
            setPreview(null);
            setPreviewNotice(null);
            goToPage('chat');
          }}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />

        {/* Center Pane: Modular Views OR Loading State OR Genie Chat */}
        {activePage !== 'chat' ? (
          activePage === 'history' ? (
            <ChatHistoryView
              token={token}
              activeConversationId={conversationId}
              onOpenConversation={async (cid) => {
                const hist = await api.getConversationMessages(token, cid);
                const loaded = (hist.messages || []).filter(
                  (m: ChatMessage) =>
                    m.role === 'user' ||
                    Boolean(m.content?.trim()) ||
                    Boolean(m.order_status) ||
                    Boolean(m.service_notice)
                );
                setConversationId(cid);
                setMessages(loaded);
                localStorage.setItem('twiggy_conversation_id', cid);
                try {
                  localStorage.setItem(CHAT_MESSAGES_KEY, JSON.stringify(loaded.slice(-60)));
                } catch {
                  // ignore
                }
                goToPage('chat');
              }}
              onDeletedConversation={(cid) => {
                if (conversationId === cid) {
                  localStorage.removeItem('twiggy_conversation_id');
                  localStorage.removeItem(CHAT_MESSAGES_KEY);
                  setConversationId(null);
                  setMessages([]);
                }
              }}
              onNewChat={() => {
                localStorage.removeItem('twiggy_conversation_id');
                localStorage.removeItem(CHAT_MESSAGES_KEY);
                setMessages([]);
                setConversationId(null);
                setPreview(null);
                setPreviewNotice(null);
                goToPage('chat');
              }}
            />
          ) : activePage === 'orders' ? (
            <OrdersView
              token={token}
              orders={orders}
              onOrderUpdated={(updated) => {
                setActiveOrder(updated);
                setOrders((prev) =>
                  prev.map((o) => (o.order_id === updated.order_id ? updated : o))
                );
                announceOrderStatusOnce(updated);
              }}
            />
          ) : !profile ? (
            <div className="flex-1 flex items-center justify-center p-12 text-sm text-[#5f6368] gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#0d55d4]" />
              {profileLoading ? 'Loading your workspace…' : 'Syncing profile…'}
            </div>
          ) : activePage === 'profile' ? (
            <ProfileView
              token={token}
              profile={profile}
              onUpdated={(updated) => {
                setProfile(updated);
                try {
                  localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(updated));
                } catch {
                  // ignore
                }
              }}
            />
          ) : (
            <RestaurantsView
              token={token}
              profile={profile}
              cart={cart}
              mode={activePage}
              onCartUpdated={(updated) => {
                setCart(updated);
                setPreview(null);
              }}
              onUpdateCartQty={handleQtyChange}
              onOpenChat={(initialPrompt) => {
                goToPage('chat');
                if (initialPrompt) {
                  void sendMessage(initialPrompt, { freshChat: true });
                } else {
                  localStorage.removeItem('twiggy_conversation_id');
                  localStorage.removeItem(CHAT_MESSAGES_KEY);
                  setMessages([]);
                  setConversationId(null);
                  setPreview(null);
                  setPreviewNotice(null);
                }
              }}
            />
          )
        ) : (
        <main className="flex-1 flex flex-col min-w-0 bg-white">
          {errorBanner && (
            <div className="mx-6 mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#b3261e] flex items-center justify-between">
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" /> {errorBanner}
              </span>
              <button onClick={() => setErrorBanner(null)} className="cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-6 py-8 space-y-6">
            {messages.length === 0 && (
              <div className="max-w-2xl mx-auto pt-16 text-center">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#f0f4f9] border border-[#e0e3e7] text-[#07327c] text-xs font-medium mb-6">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#0d55d4]" />
                  Diet, Allergen &amp; ₹2,000 Guardrails Active
                </div>
                <h2 className="text-[32px] font-semibold tracking-tight leading-[1.3]">
                  <span className="bg-gradient-to-r from-[#0d55d4] to-[#74a4e4] bg-clip-text text-transparent">
                    Hello!
                  </span>{' '}
                  <span className="text-[#1f1f1f]">What are you craving?</span>
                </h2>
                <p className="text-sm text-[#5f6368] mt-2">
                  Order in English or Hinglish. Genie uses live MCP tools and always previews before placing an order.
                </p>

                <div className="flex flex-wrap justify-center gap-2.5 mt-8">
                  {QUICK_PROMPTS.map((qp) => (
                    <button
                      key={qp}
                      onClick={() => sendMessage(qp)}
                      className="px-4 py-2.5 rounded-full border border-[#e0e3e7] bg-[#f8fafd] hover:bg-[#f0f4f9] hover:border-[#74a4e4] text-xs font-medium text-[#1f1f1f] transition cursor-pointer"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`max-w-3xl mx-auto flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                {/* Collapsible "Worked for Xs >" summary wrapping all tool-call traces */}
                {msg.role === 'assistant' && msg.tool_calls && msg.tool_calls.length > 0 && (() => {
                  const isTraceOpen = !!expandedTraces[msg.id];
                  const isAnyRunning = msg.tool_calls.some((t) => t.status === 'running');
                  const hasBlocked = msg.tool_calls.some((t) => t.status === 'blocked');
                  const totalToolMs = msg.tool_calls.reduce(
                    (sum, t) => sum + (t.latency_ms || 0),
                    0
                  );
                  const displaySec = Math.max(
                    1,
                    Math.round((msg.latency_ms ?? totalToolMs) / 1000)
                  );
                  return (
                    <div className="w-full pl-10 mb-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTraces((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                        }
                        className="inline-flex items-center gap-1 text-[13px] font-medium text-[#5f6368] hover:text-[#1f1f1f] transition cursor-pointer"
                      >
                        {isAnyRunning ? (
                          <span className="animate-pulse">Working…</span>
                        ) : (
                          <span>Worked for {displaySec}s</span>
                        )}
                        {hasBlocked && (
                          <span className="ml-1 px-1.5 py-0.5 rounded-full bg-red-100 text-[#b3261e] text-[10px] font-semibold">
                            blocked
                          </span>
                        )}
                        {isTraceOpen ? (
                          <ChevronDown className="h-3.5 w-3.5 text-[#828485]" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-[#828485]" />
                        )}
                      </button>

                      {isTraceOpen && (
                        <div className="mt-2 space-y-1.5">
                          {msg.tool_calls.map((tc: ToolTraceEntry) => {
                            const isOpen = !!expandedTools[tc.id];
                            return (
                              <div
                                key={tc.id}
                                className={`rounded-2xl border text-xs overflow-hidden ${
                                  tc.status === 'blocked'
                                    ? 'border-red-200 bg-red-50'
                                    : 'border-[#e0e3e7] bg-[#f8fafd]'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedTools((prev) => ({
                                      ...prev,
                                      [tc.id]: !prev[tc.id],
                                    }))
                                  }
                                  className="w-full px-3.5 py-2 flex items-center justify-between text-left cursor-pointer hover:bg-[#f0f4f9]/70 transition"
                                >
                                  <span className="flex items-center gap-2 font-mono">
                                    {tc.status === 'blocked' ? (
                                      <ShieldAlert className="h-3.5 w-3.5 text-[#b3261e]" />
                                    ) : (
                                      <Terminal className="h-3.5 w-3.5 text-[#0d55d4]" />
                                    )}
                                    <span className="text-[#1f1f1f] font-medium">{tc.name}</span>
                                    {tc.status === 'blocked' && (
                                      <span className="px-2 py-0.5 rounded-full bg-red-100 text-[#b3261e] text-[10px] font-sans font-semibold">
                                        GUARDRAIL BLOCKED
                                      </span>
                                    )}
                                    {tc.status === 'running' && (
                                      <span className="text-[#5f6368] font-sans animate-pulse">
                                        running…
                                      </span>
                                    )}
                                  </span>
                                  <span className="flex items-center gap-2 text-[#828485]">
                                    {tc.latency_ms !== undefined && <span>{tc.latency_ms}ms</span>}
                                    {isOpen ? (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronRight className="h-3.5 w-3.5" />
                                    )}
                                  </span>
                                </button>
                                {isOpen && (
                                  <div className="px-3.5 pb-3 pt-2 border-t border-[#e0e3e7] font-mono text-[11px] space-y-2 text-[#1f1f1f]">
                                    <div>
                                      <div className="text-[#5f6368] font-sans text-[10px] uppercase tracking-wider mb-1">
                                        Arguments
                                      </div>
                                      <pre className="whitespace-pre-wrap break-all bg-white border border-[#e0e3e7] p-2.5 rounded-xl">
                                        {JSON.stringify(tc.arguments, null, 2)}
                                      </pre>
                                    </div>
                                    {tc.result && (
                                      <div>
                                        <div className="text-[#5f6368] font-sans text-[10px] uppercase tracking-wider mb-1">
                                          Response
                                        </div>
                                        <pre className="whitespace-pre-wrap break-all bg-white border border-[#e0e3e7] p-2.5 rounded-xl max-h-48 overflow-y-auto">
                                          {JSON.stringify(tc.result, null, 2)}
                                        </pre>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {msg.role === 'user' ? (
                  <div className="rounded-[24px] px-5 py-3 text-sm leading-relaxed bg-[#f0f4f9] text-[#1f1f1f] max-w-[82%] whitespace-pre-wrap">
                    {msg.content}
                  </div>
                ) : msg.order_status ? (
                  <div className="pl-10 w-full">{renderOrderStatusCard(msg.order_status)}</div>
                ) : msg.service_notice ? (
                  <div className="pl-10 w-full">
                    <div className="w-full max-w-md rounded-2xl border border-[#e0e3e7] bg-[#f8fafd] p-4 shadow-sm">
                      <div className="flex items-start gap-3">
                        <div className="h-9 w-9 rounded-xl border border-[#74a4e4]/40 bg-[#f0f4f9] text-[#0d55d4] flex items-center justify-center shrink-0">
                          <RefreshCw className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-[#1f1f1f]">
                            {msg.service_notice.title}
                          </div>
                          <p className="text-xs text-[#5f6368] mt-0.5 leading-relaxed">
                            {msg.service_notice.message}
                          </p>
                          <div className="flex items-center gap-2 mt-3">
                            {msg.service_notice.retry_prompt && (
                              <button
                                type="button"
                                disabled={sending}
                                onClick={() => sendMessage(msg.service_notice!.retry_prompt!)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0d55d4] hover:bg-[#07327c] disabled:bg-[#b7b9bc] text-white text-xs font-medium transition cursor-pointer disabled:cursor-not-allowed"
                              >
                                <RefreshCw className="h-3 w-3" />
                                Try again
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setShowApiKeysModal(true)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white hover:bg-[#f0f4f9] border border-[#e0e3e7] text-xs font-medium text-[#1f1f1f] transition cursor-pointer"
                            >
                              <KeyRound className="h-3 w-3 text-[#5f6368]" />
                              API Keys
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3 max-w-[92%]">
                    <BrandMark size="sm" />
                    <div className="min-w-0 text-[15px] leading-relaxed text-[#1f1f1f]">
                      {msg.content ? (
                        <SimpleMarkdown content={msg.content} />
                      ) : sending ? (
                        <span className="text-[#5f6368] animate-pulse">Thinking…</span>
                      ) : (
                        ''
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          {/* Gemini Pill Prompt Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="px-6 pb-5 pt-2 bg-white"
          >
            <div className="max-w-3xl mx-auto flex items-center gap-2 rounded-[50px] border border-[#e0e3e7] bg-[#f8fafd] focus-within:bg-white focus-within:border-[#74a4e4] focus-within:shadow-md pl-5 pr-2 py-2 transition">
              <input
                id="chat-input"
                name="message"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={sending}
                placeholder="Ask Genie to find dishes, edit your cart, or order…"
                className="flex-1 bg-transparent text-sm text-[#1f1f1f] placeholder:text-[#828485] outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="h-9 w-9 rounded-full bg-[#0d55d4] hover:bg-[#07327c] disabled:bg-[#b7b9bc] text-white flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4" />
                )}
              </button>
            </div>
            <p className="max-w-3xl mx-auto text-center text-[11px] text-[#828485] mt-2">
              Always review your order preview before placing.
            </p>
          </form>
        </main>
        )}

        {/* Mobile/Tablet overlay backdrop for collapsible right panel */}
        {rightPanelOpen && (
          <div
            className="fixed inset-0 bg-[#1f1f1f]/30 z-40 xl:hidden"
            onClick={() => setRightPanelOpen(false)}
          />
        )}

        {/* Right: Clean Minimal Utility Panel (Live Cart & Order Tracker) */}
        <aside
          className={`${
            rightPanelOpen
              ? 'fixed right-0 top-0 bottom-0 z-50 flex shadow-2xl'
              : 'hidden xl:flex'
          } w-[340px] sm:w-[360px] max-w-[92vw] border-l border-[#e0e3e7] bg-[#f8fafd] flex-col overflow-y-auto p-4 gap-4 shrink-0`}
        >
          <div className="flex xl:hidden items-center justify-between pb-1">
            <span className="text-sm font-semibold text-[#1f1f1f]">Cart &amp; Order</span>
            <button
              type="button"
              onClick={() => setRightPanelOpen(false)}
              className="p-1.5 rounded-full hover:bg-[#f0f4f9] text-[#5f6368] cursor-pointer"
              aria-label="Close cart panel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Live Cart Card */}
          <section className="rounded-3xl border border-[#e0e3e7] bg-white p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-[#1f1f1f] flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-[#0d55d4]" />
                Live Cart
              </h3>
              {cart?.eta_minutes && (
                <span className="text-[11px] font-medium flex items-center gap-1 text-[#07327c] bg-[#f0f4f9] px-2.5 py-0.5 rounded-full">
                  <Clock className="h-3 w-3 text-[#0d55d4]" /> {cart.eta_minutes} min
                </span>
              )}
            </div>

            {!cart || cart.empty ? (
              <div className="py-6 text-center space-y-3">
                <div className="mx-auto h-12 w-12 rounded-2xl bg-[#f0f4f9] border border-[#e0e3e7] flex items-center justify-center text-[#0d55d4]">
                  <ShoppingBag className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[#1f1f1f]">Your cart is empty</div>
                  <p className="text-[11px] text-[#828485] px-2">
                    Browse restaurants or ask Genie to add a safe dish.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    goToPage('restaurants');
                    setRightPanelOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#f0f4f9] hover:bg-[#e8eef7] border border-[#e0e3e7] text-xs font-medium text-[#07327c] transition cursor-pointer"
                >
                  Explore restaurants
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="text-xs text-[#5f6368] border-b border-[#e0e3e7] pb-2.5">
                  <div className="font-semibold text-[#1f1f1f]">{cart.restaurant?.name}</div>
                  <div>
                    {cart.restaurant?.cuisine} · {cart.restaurant?.distance_km} km away
                  </div>
                </div>

                {cart.items.map((item) => (
                  <div key={item.dish_id} className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="text-[#1f1f1f] font-medium truncate">{item.name}</div>
                      <div className="text-[#828485]">
                        ₹{item.unit_price_inr} · spice {item.spice_level}/5
                      </div>
                    </div>
                    <div className="flex items-center gap-1 bg-[#f0f4f9] rounded-full px-1.5 py-1 border border-[#e0e3e7] shrink-0">
                      <button
                        disabled={isSidePanelLocked}
                        onClick={() => handleQtyChange(item.dish_id, item.quantity - 1)}
                        className="p-0.5 text-[#5f6368] hover:text-[#0d55d4] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                        aria-label="Decrease quantity"
                      >
                        {item.quantity === 1 ? (
                          <Trash2 className="h-3 w-3" />
                        ) : (
                          <Minus className="h-3 w-3" />
                        )}
                      </button>
                      <span className="w-5 text-center font-semibold text-[#1f1f1f]">
                        {item.quantity}
                      </span>
                      <button
                        disabled={isSidePanelLocked}
                        onClick={() => handleQtyChange(item.dish_id, item.quantity + 1)}
                        className="p-0.5 text-[#5f6368] hover:text-[#0d55d4] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}

                <div className="border-t border-[#e0e3e7] pt-3 space-y-1 text-xs">
                  <div className="flex justify-between text-[#5f6368]">
                    <span>Subtotal</span>
                    <span>₹{cart.subtotal_inr}</span>
                  </div>
                  <div className="flex justify-between text-[#5f6368]">
                    <span>Delivery fee</span>
                    <span>
                      {cart.delivery_fee_inr === 0 ? (
                        <span className="text-emerald-700 font-medium">Free</span>
                      ) : (
                        `₹${cart.delivery_fee_inr}`
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#5f6368]">
                    <span>GST</span>
                    <span>₹{cart.tax_inr}</span>
                  </div>
                  <div className="flex justify-between text-sm font-semibold text-[#1f1f1f] pt-1 border-t border-[#f0f4f9]">
                    <span>Total</span>
                    <span>₹{cart.total_inr}</span>
                  </div>
                </div>

                {cart.warnings.length > 0 && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900 space-y-1">
                    {cart.warnings.map((w, idx) => (
                      <div key={idx} className="flex items-start gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                {previewNotice && (
                  <div className="rounded-2xl border border-[#74a4e4]/60 bg-[#f0f4f9] p-3 text-[11px] text-[#07327c]">
                    {previewNotice}
                  </div>
                )}

                {!preview ? (
                  <button
                    disabled={isSidePanelLocked}
                    onClick={handlePreview}
                    className="w-full py-2.5 rounded-full bg-[#0d55d4] hover:bg-[#07327c] disabled:bg-[#b7b9bc] text-white text-xs font-medium transition cursor-pointer disabled:cursor-not-allowed"
                  >
                    {sending
                      ? 'Waiting for Genie…'
                      : cartBusy
                        ? 'Updating cart…'
                        : 'Preview Order & Get Confirmation ID'}
                  </button>
                ) : (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-emerald-800 font-semibold">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Preview Verified
                      </span>
                      <span
                        title={preview.confirmation_id}
                        className="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[10px] font-mono font-medium text-emerald-800"
                      >
                        #{preview.confirmation_id.replace(/^cfm_/, '').slice(0, 6).toUpperCase()}
                      </span>
                    </div>
                    {preview.requires_high_value_confirmation && (
                      <label className="flex items-start gap-2 text-[11px] text-amber-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={highValueAck}
                          onChange={(e) => setHighValueAck(e.target.checked)}
                          className="mt-0.5 accent-[#0d55d4]"
                        />
                        <span>
                          I explicitly confirm placing this high-value order of ₹{preview.total_inr}{' '}
                          (&gt; ₹2,000).
                        </span>
                      </label>
                    )}
                    <div className="flex gap-2">
                      <button
                        onClick={() => setPreview(null)}
                        className="flex-1 py-2 rounded-full bg-white hover:bg-[#f0f4f9] border border-[#e0e3e7] text-[#1f1f1f] font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        disabled={
                          isSidePanelLocked ||
                          (preview.requires_high_value_confirmation && !highValueAck)
                        }
                        onClick={handlePlaceOrder}
                        className="flex-1 py-2 rounded-full bg-[#0d55d4] hover:bg-[#07327c] disabled:bg-[#b7b9bc] text-white font-medium cursor-pointer disabled:cursor-not-allowed"
                      >
                        Place Order
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Live Order Tracker — ONLY shown while an order is actively in progress */}
          {activeOrder &&
            !['DELIVERED', 'CANCELLED'].includes(activeOrder.status) && (() => {
            const isCancelled = false;
            const isDelivered = false;
            const currentIdx = ORDER_STEPS.indexOf(activeOrder.status);
            const lastEvent =
              activeOrder.timeline && activeOrder.timeline.length > 0
                ? activeOrder.timeline[activeOrder.timeline.length - 1]
                : null;
            const lastUpdatedLabel = lastEvent?.timestamp
              ? new Date(lastEvent.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : null;
            const etaMin = Math.max(10, Math.floor((activeOrder.eta_minutes - 5) / 5) * 5);
            const etaMax = Math.ceil((activeOrder.eta_minutes + 5) / 5) * 5;

            return (
            <section className="rounded-3xl border border-[#e0e3e7] bg-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#1f1f1f] flex items-center gap-2">
                  <Truck className="h-4 w-4 text-[#0d55d4]" />
                  Live Order
                </h3>
                {!isDelivered && !isCancelled && token && (
                  <button
                    onClick={() => api.tickSimulator(token)}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-[#f0f4f9] hover:bg-[#e8eef7] border border-[#e0e3e7] text-[#07327c] font-medium cursor-pointer"
                    title="Advance simulator one step"
                  >
                    Step Sim
                  </button>
                )}
              </div>

              <div className="flex items-start justify-between gap-2 text-xs">
                <div>
                  <div className="font-semibold text-[#1f1f1f]">
                    {activeOrder.restaurant_name}{' '}
                    <span className="font-mono text-[10px] font-normal text-[#828485]">
                      {shortIdLabel(activeOrder.order_id, 'ord_')}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#5f6368] mt-0.5">
                    {isDelivered
                      ? 'Delivered'
                      : isCancelled
                        ? 'Order cancelled'
                        : `Est. ${etaMin}–${etaMax} min`}
                    {lastUpdatedLabel && ` · Updated ${lastUpdatedLabel}`}
                  </div>
                </div>
                <span className="font-semibold text-[#1f1f1f] shrink-0">
                  ₹{activeOrder.total_inr}
                </span>
              </div>

              <div className="pt-1">
                {ORDER_STEPS.map((step, i) => {
                  const completed =
                    !isCancelled && (isDelivered || i < currentIdx);
                  const active = !isCancelled && !isDelivered && i === currentIdx;
                  const isLast = i === ORDER_STEPS.length - 1;
                  return (
                    <div key={step} className="flex items-start gap-2.5 text-xs">
                      <div className="flex flex-col items-center">
                        {completed ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        ) : active ? (
                          <span className="h-4 w-4 rounded-full bg-[#0d55d4]/15 flex items-center justify-center shrink-0">
                            <span className="h-2.5 w-2.5 rounded-full bg-[#0d55d4]" />
                          </span>
                        ) : (
                          <span className="h-4 w-4 flex items-center justify-center shrink-0">
                            <span className="h-2 w-2 rounded-full bg-[#d0d5dd]" />
                          </span>
                        )}
                        {!isLast && (
                          <span
                            className={`w-[2px] h-4 my-0.5 rounded-full ${
                              completed ? 'bg-emerald-500/70' : 'bg-[#e0e3e7]'
                            }`}
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-2 leading-4 pb-2">
                        <span
                          className={
                            completed
                              ? 'text-emerald-800 font-medium'
                              : active
                                ? 'text-[#07327c] font-semibold'
                                : 'text-[#828485]'
                          }
                        >
                          {step.replace(/_/g, ' ')}
                        </span>
                        {active && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#0d55d4]/10 text-[#0d55d4] text-[9px] font-semibold uppercase">
                            Now
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
                {isCancelled && (
                  <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-xs text-[#b3261e] font-semibold">
                    <XCircle className="h-3.5 w-3.5" />
                    CANCELLED
                  </div>
                )}
              </div>
              {['PLACED', 'ACCEPTED'].includes(activeOrder.status) && token && (
                <button
                  disabled={cartBusy}
                  onClick={async () => {
                    if (actionInFlightRef.current) return;
                    actionInFlightRef.current = true;
                    setCartBusy(true);
                    setErrorBanner(null);
                    try {
                      const updated = await api.cancelOrder(token, activeOrder.order_id);
                      setActiveOrder(updated);
                      setOrders((prev) =>
                        prev.map((o) => (o.order_id === updated.order_id ? updated : o))
                      );
                      announceOrderStatusOnce(updated);
                    } catch (err) {
                      setErrorBanner((err as Error).message);
                    } finally {
                      actionInFlightRef.current = false;
                      setCartBusy(false);
                    }
                  }}
                  className="w-full py-2 rounded-full border border-red-200 text-[#b3261e] hover:bg-red-50 disabled:opacity-40 text-xs font-medium cursor-pointer disabled:cursor-not-allowed transition"
                >
                  {cartBusy ? 'Cancelling…' : 'Cancel Order'}
                </button>
              )}
            </section>
            );
          })()}

          {/* Recent Orders (completed/cancelled or other past orders) */}
          {orders.length > 0 && (
            <section className="rounded-3xl border border-[#e0e3e7] bg-white p-5 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-[11px] font-semibold text-[#5f6368] uppercase tracking-wider">
                  Recent Orders
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    goToPage('orders');
                    setRightPanelOpen(false);
                  }}
                  className="text-[11px] font-medium text-[#0d55d4] hover:underline cursor-pointer"
                >
                  View all
                </button>
              </div>
              {orders.slice(0, 4).map((o) => {
                const isActive = !['DELIVERED', 'CANCELLED'].includes(o.status);
                const isSelected = isActive && activeOrder?.order_id === o.order_id;
                return (
                  <button
                    key={o.order_id}
                    type="button"
                    onClick={() => {
                      if (isActive) {
                        setActiveOrder(o);
                      } else {
                        goToPage('orders');
                        setRightPanelOpen(false);
                      }
                    }}
                    className={`w-full flex items-center justify-between gap-2 text-left text-xs px-3 py-2 rounded-xl border transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#f0f4f9] border-[#74a4e4]/50'
                        : 'border-transparent hover:bg-[#f0f4f9]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[#1f1f1f] font-medium truncate">
                        {o.restaurant_name}{' '}
                        <span className="font-mono text-[10px] font-normal text-[#828485]">
                          {shortIdLabel(o.order_id, 'ord_')}
                        </span>
                      </div>
                      <div
                        className={`text-[10px] ${
                          o.status === 'DELIVERED'
                            ? 'text-emerald-700'
                            : o.status === 'CANCELLED'
                              ? 'text-[#b3261e]'
                              : 'text-[#0d55d4]'
                        }`}
                      >
                        {o.status.replace(/_/g, ' ')}
                      </div>
                    </div>
                    <span className="text-[#1f1f1f] font-semibold shrink-0">₹{o.total_inr}</span>
                  </button>
                );
              })}
            </section>
          )}
        </aside>
      </div>

      {/* MCP Token Modal */}
      {showProfileModal && (
        <div className="fixed inset-0 bg-[#1f1f1f]/35 backdrop-blur-[2px] flex items-center justify-center p-4 z-50">
          <div className="w-full max-w-md rounded-3xl border border-[#e0e3e7] bg-white p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1f1f1f]">Connect External MCP Client</h3>
              <button
                onClick={() => setShowProfileModal(false)}
                className="p-1.5 rounded-full hover:bg-[#f0f4f9] text-[#5f6368] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#5f6368] leading-relaxed">
              Generate a bearer token scoped to your diet &amp; allergen profile for Claude Desktop,
              Cursor, or MCP Inspector.
            </p>
            {mcpTokenError && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-2.5 text-xs text-[#b3261e] flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {mcpTokenError}
              </div>
            )}
            <button
              onClick={handleGenerateMcpToken}
              disabled={mcpTokenLoading}
              className="w-full py-2.5 rounded-full bg-[#0d55d4] hover:bg-[#07327c] disabled:opacity-60 text-white text-xs font-medium flex items-center justify-center gap-2 transition cursor-pointer disabled:cursor-not-allowed"
            >
              {mcpTokenLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mcpTokenLoading
                ? 'Generating token…'
                : mcpToken
                  ? 'Regenerate 7-Day MCP Token'
                  : 'Generate 7-Day MCP Token'}
            </button>
            {mcpToken && mcpTokenExpiresAt && (
              <p className="text-[11px] text-[#5f6368] text-center">
                Expires {new Date(mcpTokenExpiresAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
              </p>
            )}
            {mcpToken && (() => {
              const mcpUrl = api.getMcpEndpointUrl();
              const mcpConfigJson = JSON.stringify(
                {
                  mcpServers: {
                    'twiggy-genie': {
                      url: mcpUrl,
                      headers: { Authorization: `Bearer ${mcpToken}` },
                    },
                  },
                },
                null,
                2
              );
              const handleCopy = async (kind: 'token' | 'config', text: string) => {
                await navigator.clipboard.writeText(text);
                setMcpCopied(kind);
                setTimeout(() => setMcpCopied(null), 1800);
              };
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy('token', mcpToken)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f0f4f9] hover:bg-[#e8eef7] border border-[#e0e3e7] text-[11px] font-medium text-[#1f1f1f] transition cursor-pointer"
                    >
                      {mcpCopied === 'token' ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {mcpCopied === 'token' ? 'Token Copied' : 'Copy Token'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy('config', mcpConfigJson)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0d55d4]/10 hover:bg-[#0d55d4]/15 border border-[#0d55d4]/25 text-[11px] font-medium text-[#07327c] transition cursor-pointer"
                    >
                      {mcpCopied === 'config' ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {mcpCopied === 'config' ? 'Config Copied' : 'Copy JSON'}
                    </button>
                  </div>
                  <pre className="p-3.5 rounded-2xl bg-[#f8fafd] border border-[#e0e3e7] text-[11px] font-mono text-[#07327c] overflow-x-auto">
                    {mcpConfigJson}
                  </pre>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      <ApiKeysModal
        open={showApiKeysModal}
        onClose={() => setShowApiKeysModal(false)}
        onSaved={(saved) => setClientApiKeys(saved)}
      />
    </div>
  );
}
