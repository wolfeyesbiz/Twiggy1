import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CakeSlice,
  Check,
  CheckCircle2,
  Compass,
  Fish,
  Flame,
  Leaf,
  Loader2,
  Menu,
  MessageSquare,
  Package,
  Plus,
  Salad,
  Send,
  Settings,
  ShoppingBag,
  Soup,
  Store,
  Trash2,
  User,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type {
  CartView,
  ChatMessage,
  ConversationSummary,
  DishCardData,
  OrderPreviewResult,
  OrderView,
  PreferenceItem,
  TraceStep,
  UserProfile,
} from './types';
import {
  ApiError,
  api,
  formatRupees,
  hydrateMessages,
  setAuthToken,
  streamGenieChat,
} from './lib/api';
import { DishCard } from './components/DishCard';
import { CartPanel } from './components/CartPanel';
import { OrderTrackerCard } from './components/OrderTrackerCard';
import { BrowseView } from './components/BrowseView';
import { AuthProfileModal } from './components/AuthProfileModal';
import { McpSettingsView } from './components/McpSettingsView';
import { GenieMascot, type GenieExpression } from './components/GenieMascot';
import { LandingHome, type BrowseEntryOptions } from './components/LandingHome';

const SIDEBAR_CUISINES: Array<{ name: string; icon: typeof UtensilsCrossed }> = [
  { name: 'All', icon: UtensilsCrossed },
  { name: 'South Indian', icon: Leaf },
  { name: 'North Indian', icon: Flame },
  { name: 'Biryani', icon: Soup },
  { name: 'Chinese', icon: Soup },
  { name: 'Desserts', icon: CakeSlice },
  { name: 'Street Food', icon: Store },
  { name: 'Healthy', icon: Salad },
  { name: 'Seafood', icon: Fish },
];

const SUGGESTED_PROMPTS = [
  'Find spicy vegetarian food under ₹300',
  'Find Jain-friendly restaurants nearby',
  'Show me highly rated South Indian food',
  'Find something that arrives in 30 minutes',
  'Order my usual meal',
];

type ActiveView = 'chat' | 'browse' | 'orders' | 'settings';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [enteredApp, setEnteredApp] = useState(false);
  const [view, setView] = useState<ActiveView>('browse');
  const [genieOpen, setGenieOpen] = useState(false);
  const [genieHover, setGenieHover] = useState(false);
  const [genieMood, setGenieMood] = useState<'happy' | null>(null);
  const [selectedCuisine, setSelectedCuisine] = useState<string>('All');
  const [browseSeed, setBrowseSeed] = useState<{ city?: string; query?: string }>({});
  const [pendingEntry, setPendingEntry] = useState<BrowseEntryOptions | null>(null);

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);

  const [cart, setCart] = useState<CartView | null>(null);
  const [cartLoading, setCartLoading] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);

  const [activePreview, setActivePreview] = useState<OrderPreviewResult | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);

  const [orders, setOrders] = useState<OrderView[]>([]);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<PreferenceItem[]>([]);

  const [modalMode, setModalMode] = useState<'profile' | 'auth' | null>(null);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [authSubtitle, setAuthSubtitle] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [conflictPrompt, setConflictPrompt] = useState<{ dish: DishCardData; message: string } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const moodTimerRef = useRef<number | null>(null);

  const flashGenieHappy = useCallback(() => {
    setGenieMood('happy');
    if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
    moodTimerRef.current = window.setTimeout(() => setGenieMood(null), 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
    };
  }, []);

  const genieExpression: GenieExpression = streaming
    ? 'thinking'
    : genieMood === 'happy'
      ? 'happy'
      : genieHover
        ? 'excited'
        : 'wave';

  const showToast = useCallback((kind: 'error' | 'success', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast((curr) => (curr?.text === text ? null : curr)), 4000);
  }, []);

  const hydrateUserData = useCallback(async () => {
    setCartLoading(true);
    try {
      const [cartRes, convRes, ordersRes, prefsRes] = await Promise.all([
        api.getCart(),
        api.listConversations(),
        api.listOrders(),
        api.preferences(),
      ]);
      setCart(cartRes.data);
      setConversations(convRes.data.conversations);
      setOrders(ordersRes.data.orders);
      setPreferences(prefsRes.data.preferences);
    } catch (err) {
      setCartError(err instanceof Error ? err.message : 'Unable to sync account data.');
    } finally {
      setCartLoading(false);
    }
  }, []);

  const formatAuthSubtitle = useCallback((opts?: BrowseEntryOptions): string | null => {
    if (!opts) return null;
    if (opts.openGenie) return 'Sign in to chat with Zuzu, your food-delivery Genie.';
    if (opts.openProfile) return 'Sign in to save your dietary and allergen preferences.';
    if (opts.query) return `Sign in to search for "${opts.query}".`;
    if (opts.cuisine && opts.city && opts.city !== 'All') {
      return `Sign in to explore ${opts.cuisine} in ${opts.city}.`;
    }
    if (opts.cuisine) return `Sign in to explore ${opts.cuisine} menus.`;
    if (opts.city && opts.city !== 'All') return `Sign in to browse kitchens in ${opts.city}.`;
    return 'Sign in or create an account to browse menus and order.';
  }, []);

  const openAuthModal = useCallback(
    (tab: 'login' | 'register', opts?: BrowseEntryOptions) => {
      setAuthTab(tab);
      setPendingEntry(opts ?? null);
      setAuthSubtitle(formatAuthSubtitle(opts));
      setModalMode('auth');
    },
    [formatAuthSubtitle],
  );

  const handleSignOut = useCallback(async () => {
    await api.logout().catch(() => {});
    setAuthToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
    setConversations([]);
    setPreferences([]);
    setActiveConvId(null);
    setMessages([]);
    setActivePreview(null);
    setCartError(null);
    setGenieOpen(false);
    setMobileNavOpen(false);
    setCartOpen(false);
    setSelectedCuisine('All');
    setBrowseSeed({});
    setPendingEntry(null);
    setAuthSubtitle(null);
    setEnteredApp(false);
    window.scrollTo({ top: 0 });
    showToast('success', 'Signed out.');
  }, [showToast]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  // Complete Supabase email confirmation links (/auth/callback, #access_token=..., or ?token_hash=...)
  useEffect(() => {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const queryParams = new URLSearchParams(window.location.search);
    const accessToken = hashParams.get('access_token');
    const tokenHash = queryParams.get('token_hash');
    const type = hashParams.get('type') || queryParams.get('type') || 'signup';
    const errDesc = hashParams.get('error_description') || queryParams.get('error_description');
    const isCallbackPath = window.location.pathname === '/auth/callback';

    if (!accessToken && !tokenHash && !errDesc && !isCallbackPath) return;

    // Immediately strip sensitive confirmation tokens from the URL bar and history.
    window.history.replaceState({}, '', '/');

    if (errDesc) {
      setAuthTab('login');
      setAuthSubtitle(errDesc.replace(/\+/g, ' '));
      setModalMode('auth');
      showToast('error', errDesc.replace(/\+/g, ' '));
      return;
    }

    if (!accessToken && !tokenHash) return;

    let cancelled = false;
    api
      .confirmSupabaseAuth(
        accessToken ? { access_token: accessToken, type } : { token_hash: tokenHash!, type },
      )
      .then((res) => {
        if (cancelled) return;
        setAuthToken(res.data.token);
        setUser(res.data.user);
        setEnteredApp(true);
        void hydrateUserData();
        showToast('success', `Email confirmed! Welcome to Twiggy, ${res.data.user.full_name}.`);
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Unable to confirm email link.';
        setAuthTab('login');
        setAuthSubtitle(msg);
        setModalMode('auth');
        showToast('error', msg);
      });

    return () => {
      cancelled = true;
    };
  }, [hydrateUserData, showToast]);

  async function selectConversation(id: string) {
    setGenieOpen(true);
    setMobileNavOpen(false);
    setActiveConvId(id);
    try {
      const res = await api.getMessages(id);
      setMessages(hydrateMessages(res.data.messages));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to load conversation.');
    }
  }

  function startNewChat() {
    setGenieOpen(true);
    setActiveConvId(null);
    setMessages([]);
    setActivePreview(null);
    setMobileNavOpen(false);
    setTimeout(() => inputRef.current?.focus(), 60);
  }

  async function handleDeleteConversation(id: string) {
    try {
      await api.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) startNewChat();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to delete chat.');
    }
  }

  async function handleSend(rawPrompt?: string) {
    const text = (rawPrompt ?? input).trim();
    if (!text || streaming || !user) return;
    setGenieOpen(true);
    setInput('');

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };
    const asstId = `a_${Date.now()}`;
    const asstMsg: ChatMessage = {
      id: asstId,
      role: 'assistant',
      content: '',
      traces: [],
      dishes: [],
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, asstMsg]);
    setStreaming(true);

    let resolvedConvId = activeConvId;

    await streamGenieChat(text, activeConvId, {
      onSession: (convId) => {
        resolvedConvId = convId;
        setActiveConvId(convId);
      },
      onTrace: (step: TraceStep) => {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== asstId) return m;
            const existing = m.traces ?? [];
            const idx = existing.findIndex((t) => t.id === step.id);
            const next = idx >= 0 ? existing.map((t, i) => (i === idx ? step : t)) : [...existing, step];
            return { ...m, traces: next };
          }),
        );
      },
      onDishes: (dishes: DishCardData[]) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, dishes } : m)),
        );
      },
      onCart: (nextCart: CartView) => {
        setCart(nextCart);
        setCartError(null);
      },
      onPreview: (preview: OrderPreviewResult) => {
        setActivePreview(preview);
        setHighValueAck(false);
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, preview } : m)),
        );
      },
      onOrder: (order: OrderView) => {
        setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, order } : m)),
        );
      },
      onDelta: (chunk: string) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === asstId ? { ...m, content: m.content + chunk } : m)),
        );
      },
      onDone: async (payload) => {
        setCart(payload.cart);
        flashGenieHappy();
        if (!payload.text) {
          setMessages((prev) =>
            prev.map((m) => (m.id === asstId ? { ...m, content: 'Done.' } : m)),
          );
        }
        try {
          const convRes = await api.listConversations();
          setConversations(convRes.data.conversations);
        } catch {
          // Non-fatal
        }
      },
      onError: (err) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === asstId
              ? {
                  ...m,
                  error: err.message,
                  content: m.content || 'I could not complete that request right now.',
                }
              : m,
          ),
        );
        // Preserve unsent input for easy retry when upstream AI fails
        if (err.retryable) setInput(text);
        showToast('error', err.message);
      },
    });

    if (resolvedConvId && !activeConvId) setActiveConvId(resolvedConvId);
    setStreaming(false);
  }

  async function handleAddDish(dish: DishCardData, replaceCart = false) {
    setAddingDishId(dish.id);
    setCartError(null);
    try {
      const res = await api.addToCart(dish.id, 1, replaceCart);
      setCart(res.data);
      setActivePreview(null);
      setConflictPrompt(null);
      flashGenieHappy();
      showToast('success', `Added ${dish.name} to cart.`);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CART_RESTAURANT_CONFLICT') {
        setConflictPrompt({ dish, message: err.message });
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to add item.';
        setCartError(msg);
        showToast('error', msg);
      }
    } finally {
      setAddingDishId(null);
    }
  }

  async function handleUpdateQty(itemId: string, nextQty: number) {
    setCartError(null);
    try {
      const res = await api.updateCartItem(itemId, nextQty);
      setCart(res.data);
      setActivePreview(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update cart.';
      setCartError(msg);
      showToast('error', msg);
    }
  }

  async function handleClearCart() {
    try {
      const res = await api.clearCart();
      setCart(res.data);
      setActivePreview(null);
      setCartError(null);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to clear cart.');
    }
  }

  async function handlePreviewOrder() {
    setPreviewing(true);
    setCartError(null);
    try {
      const res = await api.previewOrder();
      setActivePreview(res.data);
      setHighValueAck(false);
      setCartOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to preview order.';
      setCartError(msg);
      showToast('error', msg);
    } finally {
      setPreviewing(false);
    }
  }

  async function handlePlaceOrder(preview: OrderPreviewResult) {
    setPlacingOrder(true);
    try {
      const orderRes = await api.placeOrder(
        preview.confirmation_id,
        preview.requires_high_value_confirmation ? highValueAck : false,
        activeConvId ?? undefined,
      );
      const order = orderRes.data;
      setOrders((prev) => [order, ...prev]);
      setActivePreview(null);
      setHighValueAck(false);
      const freshCart = await api.getCart();
      setCart(freshCart.data);
      const prefsRes = await api.preferences();
      setPreferences(prefsRes.data.preferences);
      setView('orders');
      flashGenieHappy();
      showToast('success', `Order ${order.order_number} placed!`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to place order.');
    } finally {
      setPlacingOrder(false);
    }
  }

  async function handleCancelOrder(orderId: string) {
    setCancellingOrderId(orderId);
    try {
      const res = await api.cancelOrder(orderId);
      setOrders((prev) => prev.map((o) => (o.id === res.data.id ? res.data : o)));
      showToast('success', `Order ${res.data.order_number} cancelled.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to cancel order.');
    } finally {
      setCancellingOrderId(null);
    }
  }

  const navItems: Array<{ id: ActiveView; label: string; icon: typeof MessageSquare }> = [
    { id: 'browse', label: 'Browse', icon: Compass },
    { id: 'orders', label: 'Orders', icon: Package },
    { id: 'settings', label: 'MCP & Privacy', icon: Settings },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#f7f7f7]">
      {/* Brand Lockup */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#e4e4e4] px-5">
        <button
          type="button"
          onClick={() => {
            setView('browse');
            setMobileNavOpen(false);
          }}
          className="flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#eb1700] text-sm font-extrabold text-white font-display">
            T
          </span>
          <span className="text-[19px] font-extrabold tracking-tight text-[#eb1700] font-display">
            twiggy
          </span>
        </button>
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-[#606060] hover:bg-[#e4e4e4] lg:hidden"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* Primary New Chat CTA */}
      <div className="px-4 pt-4">
        <button
          type="button"
          onClick={startNewChat}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[#191919] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#313131]"
        >
          <Plus className="h-4 w-4" />
          New chat
        </button>
      </div>

      {/* Nav Links */}
      <nav className="mt-4 space-y-0.5 px-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setView(item.id);
                setGenieOpen(false);
                setMobileNavOpen(false);
              }}
              className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white text-[#eb1700] shadow-xs'
                  : 'text-[#606060] hover:bg-[#efefef] hover:text-[#191919]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
              {item.id === 'orders' && orders.length > 0 && (
                <span className="ml-auto text-xs font-medium text-[#767676] tabular-nums">
                  {orders.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Conversation History & Cuisines */}
      <div className="mt-5 flex-1 overflow-y-auto px-3">
        <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-[#767676]">
          Cuisines
        </p>
        <ul className="mt-1.5 space-y-0.5">
          {SIDEBAR_CUISINES.map(({ name, icon: Icon }) => {
            const active = view === 'browse' && selectedCuisine === name;
            return (
              <li key={name}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCuisine(name);
                    setView('browse');
                    setGenieOpen(false);
                    setMobileNavOpen(false);
                  }}
                  className={`flex h-8.5 w-full items-center gap-2.5 rounded-lg px-3 text-[13px] font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#fff0ed] text-[#eb1700]'
                      : 'text-[#606060] hover:bg-[#efefef] hover:text-[#191919]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{name}</span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="mt-5 border-t border-[#e4e4e4] pt-4">
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-[#767676]">
            Recent chats
          </p>
          {conversations.length === 0 ? (
            <p className="mt-2 px-3 text-xs text-[#767676]">No saved chats yet.</p>
          ) : (
            <ul className="mt-1.5 space-y-0.5">
              {conversations.map((conv) => (
                <li key={conv.id} className="group flex items-center">
                  <button
                    type="button"
                    onClick={() => selectConversation(conv.id)}
                    className={`flex-1 truncate rounded-lg px-3 py-1.5 text-left text-xs font-medium transition-colors ${
                      activeConvId === conv.id && view === 'chat'
                        ? 'bg-white text-[#191919]'
                        : 'text-[#606060] hover:bg-[#efefef] hover:text-[#191919]'
                    }`}
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete chat"
                    onClick={() => handleDeleteConversation(conv.id)}
                    className="mr-1 hidden h-6 w-6 items-center justify-center rounded text-[#767676] hover:bg-[#efefef] hover:text-[#b71000] group-hover:flex"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {preferences.length > 0 && (
          <div className="mt-6 px-3">
            <p className="text-[11px] font-semibold text-[#767676]">Your favourites</p>
            <ul className="mt-1.5 space-y-1">
              {preferences.slice(0, 4).map((p, i) => (
                <li key={i} className="truncate text-xs text-[#606060]">
                  {p.label}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* User Profile & Safety Summary Footer */}
      <div className="shrink-0 border-t border-[#e4e4e4] p-3">
        {user ? (
          <button
            type="button"
            onClick={() => setModalMode('profile')}
            className="flex w-full items-center gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-[#efefef]"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#fff0ed] text-xs font-bold text-[#eb1700]">
              {user.diet === 'jain' ? 'J' : user.diet === 'veg' ? 'V' : user.diet === 'eggetarian' ? 'E' : 'N'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-[#191919]">
                {user.city} · {user.diet === 'veg' ? 'Vegetarian' : user.diet === 'jain' ? 'Jain' : user.diet === 'eggetarian' ? 'Eggetarian' : 'Non-veg'}
              </p>
              <p className="truncate text-[11px] text-[#606060] tabular-nums">
                Budget ₹{user.default_budget.toFixed(0)}
                {user.allergens.length > 0 ? ` · No ${user.allergens.join(', ')}` : ' · No allergen blocks'}
              </p>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => openAuthModal('login')}
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-white text-xs font-semibold text-[#191919] shadow-xs"
          >
            <User className="h-3.5 w-3.5" />
            Sign in
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="mt-1 w-full py-1 text-center text-[11px] font-semibold text-[#606060] hover:text-[#eb1700]"
        >
          Sign out
        </button>
      </div>
    </div>
  );

  const authModalAndToast = (
    <>
      {modalMode && (
        <AuthProfileModal
          mode={modalMode}
          initialTab={modalMode === 'auth' ? authTab : undefined}
          subtitle={modalMode === 'auth' ? authSubtitle : null}
          user={user}
          onClose={() => {
            setModalMode(null);
            setAuthSubtitle(null);
          }}
          onAuthenticated={async (nextUser) => {
            const entry = pendingEntry;
            setUser(nextUser);
            setActiveConvId(null);
            setMessages([]);
            setActivePreview(null);
            setSelectedCuisine(entry?.cuisine || 'All');
            setBrowseSeed({
              city: entry?.city,
              query: entry?.query,
            });
            setPendingEntry(null);
            setAuthSubtitle(null);
            setView('browse');
            setEnteredApp(true);
            flashGenieHappy();
            await hydrateUserData();
            if (entry?.openGenie) setGenieOpen(true);
            if (entry?.openProfile) setModalMode('profile');
            showToast('success', `Welcome back! Active profile: ${nextUser.city} · ${nextUser.diet}`);
          }}
          onProfileUpdated={async (nextUser) => {
            setUser(nextUser);
            setBrowseSeed((prev) => ({ ...prev, city: undefined }));
            const cartRes = await api.getCart();
            setCart(cartRes.data);
          }}
        />
      )}

      {toast && (
        <div
          className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2.5 text-xs font-semibold shadow-lg ${
            toast.kind === 'error' ? 'bg-[#b71000] text-white' : 'bg-[#191919] text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </>
  );

  if (!enteredApp || !user) {
    return (
      <>
        <LandingHome
          onSignIn={(opts) => openAuthModal('login', opts)}
          onSignUp={(opts) => openAuthModal('register', opts)}
          onExploreIntent={(opts) => openAuthModal('login', opts)}
        />
        {authModalAndToast}
      </>
    );
  }

  return (
    <div className="flex h-full w-full overflow-hidden bg-white text-[#191919]">
      {/* Desktop Left Sidebar */}
      <div className="hidden w-[260px] shrink-0 border-r border-[#e4e4e4] lg:block">
        {sidebarContent}
      </div>

      {/* Mobile Left Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-[272px] max-w-[82vw] border-r border-[#e4e4e4] bg-[#f7f7f7] shadow-xl">
            {sidebarContent}
          </div>
          <button
            type="button"
            aria-label="Close overlay"
            className="flex-1 bg-black/40"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      {/* Center Column */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
        {/* Top Bar (Mobile / Compact header) */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[#e4e4e4] px-4 lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileNavOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#191919] hover:bg-[#f7f7f7] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-bold text-[#191919] whitespace-nowrap">
                {view === 'chat'
                  ? 'Genie'
                  : view === 'browse'
                    ? 'Restaurants'
                    : view === 'orders'
                      ? 'Your Orders'
                      : 'MCP & Privacy'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="h-9 whitespace-nowrap rounded-full bg-[#191919] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#313131] shrink-0"
            >
              Sign out
            </button>
            <button
              type="button"
              onClick={() => setModalMode('profile')}
              className="hidden h-9 items-center gap-1.5 rounded-full border border-[#e4e4e4] bg-[#f7f7f7] px-3.5 text-xs font-semibold text-[#191919] transition-colors hover:border-[#191919] sm:inline-flex whitespace-nowrap shrink-0"
            >
              <span>{user.city}</span>
              <span aria-hidden="true" className="text-[#767676]">·</span>
              <span className="capitalize">{user.diet}</span>
              {user.allergens.length > 0 && (
                <>
                  <span aria-hidden="true" className="text-[#767676]">·</span>
                  <span className="text-[#b71000]">No {user.allergens.length}</span>
                </>
              )}
            </button>

            <button
              type="button"
              aria-label="Open cart"
              title="Your Cart"
              onClick={() => setCartOpen(true)}
              className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#e4e4e4] bg-white text-[#191919] transition-colors hover:border-[#eb1700] hover:bg-[#fff0ed] hover:text-[#eb1700] shrink-0"
            >
              <ShoppingBag className="h-4.5 w-4.5" />
              {(cart?.item_count ?? 0) > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#eb1700] px-1 text-[10px] font-bold text-white tabular-nums shadow-sm">
                  {cart!.item_count}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Active Center View */}
        <div className="min-h-0 flex-1 overflow-hidden">
          {view === 'browse' || view === 'chat' ? (
            <BrowseView
              defaultCity={browseSeed.city ?? (user.city || 'Bengaluru')}
              defaultDiet={user.diet || 'veg'}
              defaultAllergens={user.allergens || []}
              selectedCuisine={selectedCuisine}
              onCuisineChange={setSelectedCuisine}
              initialQuery={browseSeed.query}
              onAddDish={(d) => handleAddDish(d)}
              addingDishId={addingDishId}
            />
          ) : view === 'settings' ? (
            <McpSettingsView />
          ) : view === 'orders' ? (
            <div className="h-full overflow-y-auto px-6 py-6">
              <div className="mx-auto max-w-3xl space-y-5">
                <div className="border-b border-[#e4e4e4] pb-4">
                  <h1 className="text-2xl font-bold tracking-tight text-[#191919]">
                    Live Order Tracking
                  </h1>
                  <p className="mt-1 text-sm text-[#606060]">
                    Orders progress automatically from Placed through Delivered via live server-sent updates.
                  </p>
                </div>
                {orders.length === 0 ? (
                  <div className="py-16 text-center">
                    <p className="text-base font-bold text-[#191919]">No orders placed yet</p>
                    <p className="mt-1 text-sm text-[#606060]">
                      Ask Genie for a recommendation or browse restaurants to place your first order.
                    </p>
                    <button
                      type="button"
                      onClick={() => setGenieOpen(true)}
                      className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-[#eb1700] px-5 text-sm font-bold text-white hover:bg-[#d91400]"
                    >
                      Ask Genie
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {orders.map((order) => (
                      <OrderTrackerCard
                        key={order.id}
                        initialOrder={order}
                        onCancel={handleCancelOrder}
                        cancelling={cancellingOrderId === order.id}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </main>

      {/* Floating Genie Drawer */}
      {genieOpen && (
        <section
          aria-label="Genie chat"
          className="genie-panel fixed bottom-24 right-5 z-40 flex h-[min(580px,72vh)] w-[min(390px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-[#e4e4e4] bg-white shadow-2xl"
        >
          <div className="flex shrink-0 items-center gap-2 bg-[#191919] px-3.5 py-2.5 text-white">
            <GenieMascot size={36} expression={genieExpression} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold leading-tight">Zuzu, your Genie</p>
              <p className="text-[10px] text-white/70">
                {streaming
                  ? 'Searching kitchens & checking diet...'
                  : genieMood === 'happy'
                    ? 'Order picked fresh for you!'
                    : 'Your food delivery genie'}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close chat"
              onClick={() => setGenieOpen(false)}
              className="flex h-7 w-7 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-4 py-4">
              {messages.length === 0 ? (
                <div className="py-4">
                  <h2 className="text-xl font-extrabold leading-tight tracking-tight text-[#191919]">
                    Good food. Smart choices. One conversation.
                  </h2>
                  <p className="mt-2.5 text-xs leading-relaxed text-[#606060]">
                    Tell Genie what you&apos;re craving. I&apos;ll search 120 restaurants and 3,000 dishes, enforce your diet and allergen rules, and prepare your order for confirmation.
                  </p>
                  <div className="mt-5 grid gap-2">
                    {SUGGESTED_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => handleSend(prompt)}
                        className="group flex items-center justify-between gap-3 rounded-xl border border-[#e4e4e4] bg-[#f7f7f7] px-3.5 py-2.5 text-left text-xs font-semibold text-[#191919] transition-colors hover:border-[#191919] hover:bg-white"
                      >
                        <span>{prompt}</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#767676] transition-transform group-hover:translate-x-0.5 group-hover:text-[#eb1700]" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4 pb-2">
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={msg.role === 'user' ? 'flex justify-end' : 'space-y-2.5'}
                    >
                      {msg.role === 'user' ? (
                        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#191919] px-3.5 py-2.5 text-xs leading-relaxed text-white">
                          {msg.content}
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {msg.traces && msg.traces.length > 0 && (
                            <div className="space-y-1 rounded-xl border border-[#efefef] bg-[#f7f7f7] px-3 py-2">
                              {msg.traces.map((step) => (
                                <div key={step.id} className="flex items-center gap-2 text-[11px] text-[#606060]">
                                  {step.status === 'running' ? (
                                    <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#eb1700]" />
                                  ) : step.status === 'error' ? (
                                    <AlertTriangle className="h-3 w-3 shrink-0 text-[#b71000]" />
                                  ) : (
                                    <CheckCircle2 className="h-3 w-3 shrink-0 text-[#1d8f1d]" />
                                  )}
                                  <span className="font-semibold text-[#191919]">{step.label}</span>
                                  {step.summary && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="truncate">{step.summary}</span>
                                    </>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          <div className="text-xs leading-relaxed text-[#191919] whitespace-pre-wrap">
                            {msg.content || (streaming ? 'Thinking...' : '')}
                          </div>

                          {msg.error && (
                            <div className="flex items-start gap-2 rounded-lg border border-[#fec7bd] bg-[#fff0ed] p-2.5 text-xs text-[#b71000]">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span>{msg.error}</span>
                            </div>
                          )}

                          {msg.dishes && msg.dishes.length > 0 && (
                            <div className="grid grid-cols-1 gap-3 pt-1">
                              {msg.dishes.map((dish) => (
                                <DishCard
                                  key={dish.id}
                                  dish={dish}
                                  onAdd={(d) => handleAddDish(d)}
                                  adding={addingDishId === dish.id}
                                />
                              ))}
                            </div>
                          )}

                          {msg.order && (
                            <OrderTrackerCard
                              initialOrder={msg.order}
                              onCancel={handleCancelOrder}
                              cancelling={cancellingOrderId === msg.order.id}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            <div className="shrink-0 border-t border-[#e4e4e4] bg-white px-3.5 py-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSend();
                }}
                className="flex items-end gap-2 rounded-2xl border border-[#d4d4d4] bg-[#f7f7f7] p-1.5 transition-colors focus-within:border-[#191919] focus-within:bg-white"
              >
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder="Ask Genie for a meal or type yes/confirm..."
                  className="max-h-24 flex-1 resize-none bg-transparent px-2 py-1.5 text-xs text-[#191919] outline-none placeholder:text-[#767676]"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || streaming}
                  aria-label="Send message"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#eb1700] text-white transition-colors hover:bg-[#d91400] disabled:bg-[#d4d4d4] disabled:text-[#606060]"
                >
                  {streaming ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                </button>
              </form>
              <p className="mt-1.5 text-center text-[10px] text-[#767676]">
                Diet, allergen, budget, and confirmation rules are verified by the backend.
              </p>
            </div>
          </div>
        </section>
      )}

      <button
        type="button"
        aria-label="Chat with Genie"
        title="Chat with Zuzu, your food delivery Genie"
        onMouseEnter={() => setGenieHover(true)}
        onMouseLeave={() => setGenieHover(false)}
        onClick={() => {
          setGenieOpen((o) => {
            const next = !o;
            if (next) flashGenieHappy();
            return next;
          });
        }}
        className="fixed bottom-5 right-5 z-40 rounded-full border border-[#e4e4e4] bg-white p-1.5 shadow-xl transition-transform hover:scale-105"
      >
        <GenieMascot size={56} expression={genieExpression} />
      </button>

      {/* Slide-over Cart Drawer (opens only when clicking the Cart symbol) */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            aria-label="Close cart overlay"
            className="flex-1 bg-black/40"
            onClick={() => setCartOpen(false)}
          />
          <div className="w-[360px] max-w-[92vw] bg-white shadow-2xl">
            <CartPanel
              cart={cart}
              loading={cartLoading}
              error={cartError}
              previewing={previewing}
              onUpdateQty={handleUpdateQty}
              onClear={handleClearCart}
              onPreview={handlePreviewOrder}
              onClose={() => setCartOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Explicit Order Confirmation Modal (Phase B) */}
      {activePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#e4e4e4] px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-[#191919]">Confirm your order</h2>
                <p className="text-xs text-[#606060]">{activePreview.restaurant_name}</p>
              </div>
              <button
                type="button"
                aria-label="Cancel preview"
                onClick={() => setActivePreview(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#606060] hover:bg-[#f7f7f7]"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="max-h-[70vh] space-y-4 overflow-y-auto px-6 py-5">
              <ul className="divide-y divide-[#efefef] text-sm">
                {activePreview.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-3 py-2">
                    <span className="text-[#191919]">
                      {item.quantity}× {item.dish_name}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {formatRupees(item.line_total)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="space-y-1 border-t border-[#efefef] pt-3 text-sm">
                <div className="flex justify-between text-[#606060]">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatRupees(activePreview.subtotal)}</span>
                </div>
                <div className="flex justify-between text-[#606060]">
                  <span>Delivery fee</span>
                  <span className="tabular-nums">
                    {activePreview.delivery_fee === 0 ? 'Free' : formatRupees(activePreview.delivery_fee)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#efefef] pt-2 text-base font-bold text-[#191919]">
                  <span>Total</span>
                  <span className="tabular-nums">{formatRupees(activePreview.total)}</span>
                </div>
              </div>

              <div className="rounded-lg bg-[#f7f7f7] p-3 text-xs text-[#606060]">
                <p className="font-semibold text-[#191919]">Delivery details</p>
                <p className="mt-0.5">{activePreview.delivery_address}</p>
                <p className="mt-1 tabular-nums">
                  ETA: ~{activePreview.eta.total_minutes} min ({activePreview.eta.prep_minutes}m prep + {activePreview.eta.travel_minutes}m travel)
                </p>
                <p className="mt-1 text-[11px] text-[#767676]">
                  Single-use confirmation expires at {new Date(activePreview.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.
                </p>
              </div>

              {activePreview.warnings.length > 0 && (
                <div className="space-y-1 rounded-lg border border-[#f5d59c] bg-[#fff6e5] p-3 text-xs text-[#8f5600]">
                  {activePreview.warnings.map((w, idx) => (
                    <p key={idx} className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{w}</span>
                    </p>
                  ))}
                </div>
              )}

              {activePreview.requires_high_value_confirmation && (
                <label className="flex items-start gap-2.5 rounded-lg border border-[#fec7bd] bg-[#fff0ed] p-3 text-xs font-medium text-[#b71000]">
                  <input
                    type="checkbox"
                    checked={highValueAck}
                    onChange={(e) => setHighValueAck(e.target.checked)}
                    className="mt-0.5 accent-[#eb1700]"
                  />
                  <span>
                    I explicitly confirm placing this high-value order above ₹2,000 ({formatRupees(activePreview.total)}).
                  </span>
                </label>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setActivePreview(null)}
                  className="h-11 flex-1 rounded-full border border-[#d4d4d4] text-sm font-semibold text-[#191919] hover:bg-[#f7f7f7]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    placingOrder ||
                    (activePreview.requires_high_value_confirmation && !highValueAck)
                  }
                  onClick={() => handlePlaceOrder(activePreview)}
                  className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#eb1700] text-sm font-bold text-white hover:bg-[#d91400] disabled:bg-[#d4d4d4] disabled:text-[#606060]"
                >
                  <Check className="h-4 w-4" />
                  {placingOrder ? 'Placing...' : 'Approve & Place'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Restaurant Conflict Confirmation */}
      {conflictPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-[#191919]">Replace cart items?</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#606060]">{conflictPrompt.message}</p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setConflictPrompt(null)}
                className="h-10 flex-1 rounded-full border border-[#d4d4d4] text-sm font-semibold text-[#191919]"
              >
                Keep current
              </button>
              <button
                type="button"
                onClick={() => handleAddDish(conflictPrompt.dish, true)}
                className="h-10 flex-1 rounded-full bg-[#eb1700] text-sm font-bold text-white hover:bg-[#d91400]"
              >
                Replace cart
              </button>
            </div>
          </div>
        </div>
      )}

      {authModalAndToast}
    </div>
  );
}
