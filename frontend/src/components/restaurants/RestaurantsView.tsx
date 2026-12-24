import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CakeSlice,
  Clock,
  Flame,
  Heart,
  Leaf,
  Loader2,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Salad,
  Search,
  ShieldCheck,
  Soup,
  Sparkles,
  Star,
  Store,
  Trash2,
  Utensils,
  UtensilsCrossed,
} from 'lucide-react';
import * as api from '../../api';
import type { CartState, MenuResponse, RestaurantSummary, UserProfile } from '../../types';

const CUISINES = [
  'Biryani',
  'Chinese',
  'Desserts',
  'Healthy',
  'North Indian',
  'Seafood',
  'South Indian',
  'Street Food',
];

type SortOption = 'rating' | 'eta' | 'price';

function getCuisineVisual(cuisine: string) {
  const key = cuisine.toLowerCase();
  if (key.includes('biryani')) {
    return { Icon: Flame, bg: 'from-[#e8eef7] to-[#dce7f7]', iconColor: 'text-[#0d55d4]' };
  }
  if (key.includes('chinese')) {
    return { Icon: Soup, bg: 'from-[#eef3fa] to-[#e0e8f5]', iconColor: 'text-[#07327c]' };
  }
  if (key.includes('dessert')) {
    return { Icon: CakeSlice, bg: 'from-[#f0f4f9] to-[#e5ecf6]', iconColor: 'text-[#0d55d4]' };
  }
  if (key.includes('healthy')) {
    return { Icon: Salad, bg: 'from-[#eaf4ef] to-[#dcf0e6]', iconColor: 'text-emerald-700' };
  }
  if (key.includes('seafood')) {
    return { Icon: UtensilsCrossed, bg: 'from-[#e6f0f8] to-[#d9e8f5]', iconColor: 'text-[#07327c]' };
  }
  if (key.includes('street')) {
    return { Icon: Utensils, bg: 'from-[#f1f5fb] to-[#e4ecf7]', iconColor: 'text-[#0d55d4]' };
  }
  if (key.includes('south')) {
    return { Icon: Leaf, bg: 'from-[#ebf4f0] to-[#ddeee6]', iconColor: 'text-emerald-700' };
  }
  return { Icon: Store, bg: 'from-[#f0f4f9] to-[#e3ebf5]', iconColor: 'text-[#0d55d4]' };
}

function formatEtaRange(etaMinutes: number): string {
  const min = Math.max(10, Math.floor((etaMinutes - 5) / 5) * 5);
  const max = Math.ceil((etaMinutes + 5) / 5) * 5;
  return `${min}–${max} min`;
}

function formatAllergenLabel(raw: string): string {
  const map: Record<string, string> = {
    peanut: 'Peanut',
    tree_nut: 'Tree Nut',
    dairy: 'Dairy',
    gluten: 'Gluten',
    soy: 'Soy',
    egg: 'Egg',
    shellfish: 'Shellfish',
  };
  return map[raw] || raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

interface RestaurantsViewProps {
  token: string;
  profile: UserProfile;
  cart: CartState | null;
  mode: 'home' | 'restaurants' | 'favourites';
  onCartUpdated: (cart: CartState) => void;
  onUpdateCartQty: (dishId: string, nextQty: number) => Promise<void>;
  onOpenChat: (initialPrompt?: string) => void;
}

export function RestaurantsView({
  token,
  profile,
  cart,
  mode,
  onCartUpdated,
  onUpdateCartQty,
  onOpenChat,
}: RestaurantsViewProps) {
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [favouriteIds, setFavouriteIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [query, setQuery] = useState('');
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>([]);
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [minRating, setMinRating] = useState<string>('');
  const [maxEta, setMaxEta] = useState<string>('');
  const [includeClosed, setIncludeClosed] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('rating');

  // Menu detail state
  const [selectedMenu, setSelectedMenu] = useState<MenuResponse | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [onlySafe, setOnlySafe] = useState(true);
  const [menuQuery, setMenuQuery] = useState('');
  const [menuDietFilter, setMenuDietFilter] = useState<'all' | 'veg' | 'jain' | 'egg' | 'nonveg'>('all');
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (query.trim()) count += 1;
    if (selectedCuisines.length > 0) count += selectedCuisines.length;
    if (maxPrice) count += 1;
    if (minRating) count += 1;
    if (maxEta) count += 1;
    if (includeClosed) count += 1;
    return count;
  }, [query, selectedCuisines, maxPrice, minRating, maxEta, includeClosed]);

  const loadList = async (overrides?: {
    query?: string;
    maxPrice?: string;
    minRating?: string;
    maxEta?: string;
    includeClosed?: boolean;
  }) => {
    setLoading(true);
    setError(null);
    const q = overrides?.query ?? query;
    const mp = overrides?.maxPrice ?? maxPrice;
    const mr = overrides?.minRating ?? minRating;
    const me = overrides?.maxEta ?? maxEta;
    const ic = overrides?.includeClosed ?? includeClosed;

    try {
      const [favOutcome, restOutcome] = await Promise.allSettled([
        api.listFavourites(token),
        mode === 'favourites'
          ? Promise.resolve(null)
          : api.searchRestaurants(token, {
              query: q.trim() || undefined,
              city: profile.city,
              // Pass single cuisine to backend; filter multi-select client-side from full city set
              cuisine: selectedCuisines.length === 1 ? selectedCuisines[0] : undefined,
              max_price: mp ? Number(mp) : undefined,
              min_rating: mr ? Number(mr) : undefined,
              max_eta_minutes: me ? Number(me) : undefined,
              include_closed: ic,
              limit: mode === 'home' ? 20 : 30,
            }),
      ]);

      const favList = favOutcome.status === 'fulfilled' ? favOutcome.value.favourites : [];
      setFavouriteIds(new Set(favList.map((f) => f.id)));

      if (mode === 'favourites') {
        if (favOutcome.status === 'rejected') {
          throw favOutcome.reason;
        }
        setRestaurants(favList);
      } else {
        if (restOutcome.status === 'rejected') {
          throw restOutcome.reason;
        }
        setRestaurants(restOutcome.value?.restaurants ?? []);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelectedMenu(null);
    void loadList();
  }, [mode, profile.city, selectedCuisines.join(','), includeClosed]);

  const displayedRestaurants = useMemo(() => {
    let list = [...restaurants];
    if (selectedCuisines.length > 1) {
      const allowed = new Set(selectedCuisines.map((c) => c.toLowerCase()));
      list = list.filter((r) => allowed.has(r.cuisine.toLowerCase()));
    }
    list.sort((a, b) => {
      if (sortBy === 'eta') return a.eta_minutes - b.eta_minutes;
      if (sortBy === 'price') {
        const pa = a.min_dish_price ?? Number.MAX_SAFE_INTEGER;
        const pb = b.min_dish_price ?? Number.MAX_SAFE_INTEGER;
        return pa - pb;
      }
      return b.rating - a.rating;
    });
    return list;
  }, [restaurants, selectedCuisines, sortBy]);

  // Real budget match check — never claim "within ₹X" unless returned dishes actually fit
  const hasWithinBudgetOption = useMemo(() => {
    return displayedRestaurants.some(
      (r) => typeof r.min_dish_price === 'number' && r.min_dish_price <= profile.default_budget_inr
    );
  }, [displayedRestaurants, profile.default_budget_inr]);

  const toggleCuisine = (c: string) => {
    setSelectedCuisines((prev) =>
      prev.includes(c) ? prev.filter((item) => item !== c) : [...prev, c]
    );
  };

  const clearAllFilters = () => {
    setQuery('');
    setSelectedCuisines([]);
    setMaxPrice('');
    setMinRating('');
    setMaxEta('');
    setIncludeClosed(false);
    setSortBy('rating');
    void loadList({ query: '', maxPrice: '', minRating: '', maxEta: '', includeClosed: false });
  };

  const openMenu = async (restaurantId: string) => {
    setMenuLoading(true);
    setMenuQuery('');
    setMenuDietFilter('all');
    setError(null);
    try {
      const m = await api.getRestaurantMenu(token, restaurantId, { only_safe: false });
      setSelectedMenu(m);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setMenuLoading(false);
    }
  };

  const toggleFav = async (e: React.MouseEvent, restaurantId: string) => {
    e.stopPropagation();
    try {
      if (favouriteIds.has(restaurantId)) {
        await api.removeFavourite(token, restaurantId);
        const next = new Set(favouriteIds);
        next.delete(restaurantId);
        setFavouriteIds(next);
        if (mode === 'favourites') {
          setRestaurants((prev) => prev.filter((r) => r.id !== restaurantId));
        }
      } else {
        await api.addFavourite(token, restaurantId);
        const next = new Set(favouriteIds);
        next.add(restaurantId);
        setFavouriteIds(next);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleAddDish = async (dishId: string, dishName: string) => {
    setAddingDishId(dishId);
    setError(null);
    try {
      const updated = await api.addCartItem(token, dishId, 1, false);
      onCartUpdated(updated);
      setToast(`Added ${dishName} to cart`);
      setTimeout(() => setToast(null), 2200);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAddingDishId(null);
    }
  };

  if (menuLoading) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 text-[#5f6368] text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-[#0d55d4]" />
        Loading menu…
      </div>
    );
  }

  // Restaurant Menu Details View
  if (selectedMenu) {
    const rest = selectedMenu.restaurant;
    const mq = menuQuery.trim().toLowerCase();
    const cartQtyByDish = new Map<string, number>(
      (cart?.items || []).map((item) => [item.dish_id, item.quantity])
    );
    const displayedDishes = selectedMenu.dishes.filter((d) => {
      if (onlySafe && !d.is_safe_for_user) return false;
      if (mq && !d.name.toLowerCase().includes(mq)) return false;
      if (menuDietFilter === 'veg' && d.veg_type !== 'veg') return false;
      if (menuDietFilter === 'jain' && !d.jain_friendly) return false;
      if (menuDietFilter === 'egg' && d.veg_type !== 'egg') return false;
      if (menuDietFilter === 'nonveg' && d.veg_type !== 'nonveg') return false;
      return true;
    });
    const { Icon: RestIcon, bg: restBg, iconColor: restIconColor } = getCuisineVisual(rest.cuisine);
    const dishEtas = selectedMenu.dishes
      .map((d) => d.eta_minutes)
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
    const headerEtaMinutes =
      typeof rest.eta_minutes === 'number' && Number.isFinite(rest.eta_minutes)
        ? rest.eta_minutes
        : dishEtas.length > 0
          ? Math.min(...dishEtas)
          : null;

    return (
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        <div className="max-w-4xl mx-auto space-y-5">
          <button
            type="button"
            onClick={() => setSelectedMenu(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#f0f4f9] hover:bg-[#e8eef7] text-xs font-medium text-[#1f1f1f] transition cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to restaurants
          </button>

          {error && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-[#b3261e] flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {error}
              </span>
              <button
                type="button"
                onClick={() => void openMenu(rest.id)}
                className="px-2.5 py-1 rounded-full bg-white border border-red-200 text-[#b3261e] font-medium hover:bg-red-100 cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {toast && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 font-medium">
              {toast}
            </div>
          )}

          <div className="rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div
                  className={`h-12 w-12 rounded-2xl bg-gradient-to-br ${restBg} border border-white flex items-center justify-center shrink-0`}
                >
                  <RestIcon className={`h-5 w-5 ${restIconColor}`} />
                </div>
                <div>
                  <h2 className="text-2xl font-semibold text-[#1f1f1f]">{rest.name}</h2>
                  <p className="text-sm text-[#5f6368] mt-0.5">
                    {rest.cuisine} · {rest.city} · {rest.open_hours}
                  </p>
                  <p className="text-xs text-[#5f6368] mt-1 inline-flex items-center gap-2">
                    {headerEtaMinutes !== null && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[#0d55d4]" />
                        Est. {formatEtaRange(headerEtaMinutes)}
                      </span>
                    )}
                    {typeof rest.distance_km === 'number' && (
                      <>
                        {headerEtaMinutes !== null && <span className="text-[#b7b9bc]">·</span>}
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {rest.distance_km} km
                        </span>
                      </>
                    )}
                  </p>
                  {rest.description_plain && (
                    <p className="text-xs text-[#5f6368] mt-2">{rest.description_plain}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-3 py-1 rounded-full text-xs font-medium ${
                    rest.is_open
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-red-50 text-[#b3261e] border border-red-200'
                  }`}
                >
                  {rest.is_open ? 'Open' : 'Closed'}
                </span>
                <span className="px-3 py-1 rounded-full bg-white border border-[#e0e3e7] text-xs font-medium text-[#1f1f1f] flex items-center gap-1">
                  <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500" />
                  {rest.rating}
                </span>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#e0e3e7]">
              <div className="flex items-center gap-2 text-xs text-[#07327c]">
                <ShieldCheck className="h-4 w-4 text-[#0d55d4]" />
                Filtered for <strong className="uppercase">{profile.diet}</strong>
                {profile.allergens.length > 0 &&
                  ` · No ${profile.allergens.map(formatAllergenLabel).join(', ')}`}
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[#1f1f1f] cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlySafe}
                  onChange={(e) => setOnlySafe(e.target.checked)}
                  className="accent-[#0d55d4]"
                />
                Show safe dishes only
              </label>
            </div>
          </div>

          {/* Menu search & category/dietary filters */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="flex-1 flex items-center gap-2 rounded-full border border-[#e0e3e7] bg-white focus-within:border-[#74a4e4] px-4 py-2">
              <Search className="h-4 w-4 text-[#828485] shrink-0" />
              <input
                value={menuQuery}
                onChange={(e) => setMenuQuery(e.target.value)}
                placeholder="Search dishes in this menu…"
                aria-label="Search menu dishes"
                className="flex-1 text-sm text-[#1f1f1f] outline-none bg-transparent"
              />
              {menuQuery && (
                <button
                  type="button"
                  onClick={() => setMenuQuery('')}
                  className="text-xs text-[#5f6368] hover:text-[#1f1f1f] cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'veg', 'jain', 'egg', 'nonveg'] as const).map((df) => (
                <button
                  key={df}
                  type="button"
                  onClick={() => setMenuDietFilter(df)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer capitalize ${
                    menuDietFilter === df
                      ? 'bg-[#0d55d4]/10 border-[#0d55d4]/40 text-[#07327c]'
                      : 'bg-white border-[#e0e3e7] text-[#5f6368] hover:bg-[#f0f4f9]'
                  }`}
                >
                  {df === 'all' ? 'All' : df === 'nonveg' ? 'Non-Veg' : df}
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            {displayedDishes.length === 0 ? (
              <div className="col-span-full rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] text-center py-12 px-4 space-y-2.5">
                <div className="text-sm font-medium text-[#1f1f1f]">
                  No dishes match these filters
                </div>
                <p className="text-xs text-[#5f6368]">
                  Try clearing your search or toggling the safety filter to inspect blocked items.
                </p>
                {(menuQuery || menuDietFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuQuery('');
                      setMenuDietFilter('all');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#e0e3e7] text-xs font-medium text-[#07327c] hover:bg-[#f0f4f9] cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset menu filters
                  </button>
                )}
              </div>
            ) : (
              displayedDishes.map((d) => {
                const qtyInCart = cartQtyByDish.get(d.id) ?? 0;
                const isBusy = addingDishId === d.id;
                const isAvailable = d.is_available !== false;
                const userAllergenSet = new Set(profile.allergens);
                const DishIcon =
                  d.veg_type === 'veg' ? Leaf : d.veg_type === 'egg' ? Utensils : Flame;

                return (
                <div
                  key={d.id}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                    !isAvailable
                      ? 'border-[#e0e3e7] bg-[#f8fafd] opacity-70'
                      : d.is_safe_for_user
                        ? 'border-[#e0e3e7] bg-white'
                        : 'border-red-100 bg-red-50/40 opacity-85'
                  }`}
                >
                  <div>
                    <div className="flex items-start gap-3">
                      {/* Clean category/dietary dish icon badge (no unrelated stock images) */}
                      <div
                        className={`h-11 w-11 rounded-2xl border flex items-center justify-center shrink-0 ${
                          d.veg_type === 'veg'
                            ? 'bg-emerald-50 border-emerald-200/80 text-emerald-700'
                            : d.veg_type === 'egg'
                              ? 'bg-amber-50 border-amber-200/80 text-amber-700'
                              : 'bg-red-50 border-red-200/80 text-[#b3261e]'
                        }`}
                      >
                        <DishIcon className="h-4.5 w-4.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[#1f1f1f] leading-snug">
                            {d.name}
                          </h3>
                          <span className="text-sm font-semibold text-[#1f1f1f] shrink-0">
                            ₹{d.price}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[11px]">
                          <span
                            className={`px-2 py-0.5 rounded-full font-medium capitalize ${
                              d.veg_type === 'veg'
                                ? 'bg-emerald-50 text-emerald-700'
                                : d.veg_type === 'egg'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-red-50 text-[#b3261e]'
                            }`}
                          >
                            {d.veg_type}
                          </span>
                          {d.jain_friendly && (
                            <span className="px-2 py-0.5 rounded-full bg-[#f0f4f9] text-[#07327c] font-medium">
                              Jain
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full bg-[#f8fafd] border border-[#e0e3e7] text-[#5f6368] inline-flex items-center gap-0.5">
                            <Flame className="h-3 w-3 text-[#0d55d4]" />
                            {d.spice_level}/5
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[#f8fafd] border border-[#e0e3e7] text-[#5f6368] inline-flex items-center gap-0.5">
                            <Clock className="h-3 w-3" />
                            {formatEtaRange(d.eta_minutes)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Distinct dataset allergen chips — Peanut vs Tree Nut clearly separated */}
                    <div className="flex flex-wrap items-center gap-1.5 mt-3">
                      {d.allergens.length > 0 ? (
                        d.allergens.map((allergen) => {
                          const isUserExcluded = userAllergenSet.has(allergen);
                          return (
                            <span
                              key={allergen}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                                isUserExcluded
                                  ? 'bg-red-100 border-red-300 text-[#b3261e]'
                                  : allergen === 'peanut' || allergen === 'tree_nut'
                                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                                    : 'bg-[#f8fafd] border-[#e0e3e7] text-[#5f6368]'
                              }`}
                            >
                              {formatAllergenLabel(allergen)}
                            </span>
                          );
                        })
                      ) : (
                        <span className="text-[11px] text-[#828485]">
                          No declared allergens
                        </span>
                      )}
                    </div>

                    {!d.is_safe_for_user && d.blocked_reasons.length > 0 && (
                      <p className="text-[11px] text-[#b3261e] mt-1.5">
                        {d.blocked_reasons.join(' ')}
                      </p>
                    )}
                    {!isAvailable && (
                      <p className="text-[11px] text-[#5f6368] mt-1.5 font-medium">
                        Currently unavailable
                      </p>
                    )}
                  </div>

                  {/* Inline quantity controls (− qty +) synced with backend when dish is in cart */}
                  {qtyInCart > 0 && rest.is_open && isAvailable && d.is_safe_for_user ? (
                    <div className="w-full flex items-center justify-between rounded-full bg-[#f0f4f9] border border-[#74a4e4]/60 px-2 py-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setAddingDishId(d.id);
                          try {
                            await onUpdateCartQty(d.id, qtyInCart - 1);
                          } finally {
                            setAddingDishId(null);
                          }
                        }}
                        className="h-7 w-7 rounded-full bg-white hover:bg-[#e8eef7] text-[#07327c] flex items-center justify-center border border-[#e0e3e7] cursor-pointer disabled:opacity-40"
                        aria-label={`Decrease quantity of ${d.name}`}
                      >
                        {qtyInCart === 1 ? (
                          <Trash2 className="h-3.5 w-3.5 text-[#b3261e]" />
                        ) : (
                          <Minus className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <span className="text-xs font-semibold text-[#07327c] inline-flex items-center gap-1.5">
                        {isBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                        {qtyInCart} in cart
                      </span>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setAddingDishId(d.id);
                          try {
                            await onUpdateCartQty(d.id, qtyInCart + 1);
                          } finally {
                            setAddingDishId(null);
                          }
                        }}
                        className="h-7 w-7 rounded-full bg-[#0d55d4] hover:bg-[#07327c] text-white flex items-center justify-center cursor-pointer disabled:opacity-40"
                        aria-label={`Increase quantity of ${d.name}`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!rest.is_open || !isAvailable || !d.is_safe_for_user || isBusy}
                      onClick={() => handleAddDish(d.id, d.name)}
                      className="w-full py-2 rounded-full bg-[#0d55d4] hover:bg-[#07327c] disabled:bg-[#e0e3e7] disabled:text-[#828485] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      {!rest.is_open
                        ? 'Restaurant Closed'
                        : !isAvailable
                          ? 'Unavailable'
                          : d.is_safe_for_user
                            ? 'Add to Cart'
                            : 'Blocked by Safety Profile'}
                    </button>
                  )}
                </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Hero / Header — dynamic & honest against actual backend results */}
        {mode === 'home' ? (
          <div className="rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-[26px] sm:text-[28px] font-semibold tracking-tight text-[#1f1f1f]">
                Fresh food in <span className="text-[#0d55d4]">{profile.city}</span>
              </h2>
              <p className="text-sm text-[#5f6368] mt-1">
                {!loading && hasWithinBudgetOption
                  ? `Discover restaurants with safe dishes starting within your ₹${profile.default_budget_inr} budget.`
                  : 'Discover restaurants and build your next meal safely with Genie.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenChat(
                  hasWithinBudgetOption
                    ? `Find spicy ${profile.diet} food under ₹${profile.default_budget_inr}`
                    : `Show me top-rated ${profile.diet} options in ${profile.city}`
                )
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0d55d4] hover:bg-[#07327c] text-white text-xs font-medium shadow-sm transition cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              Order with Genie
            </button>
          </div>
        ) : (
          <div>
            <h2 className="text-2xl font-semibold text-[#1f1f1f]">
              {mode === 'favourites' ? 'Favourites' : `Restaurants in ${profile.city}`}
            </h2>
            <p className="text-sm text-[#5f6368] mt-0.5">
              {mode === 'favourites'
                ? 'Your saved restaurants for quick reordering.'
                : `Filtered for ${profile.diet.toUpperCase()}${
                    profile.allergens.length > 0 ? ` · No ${profile.allergens.join(', ')}` : ''
                  }.`}
            </p>
          </div>
        )}

        {/* Search & Filters (Home & Restaurants) */}
        {mode !== 'favourites' && (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadList();
              }}
              className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5"
            >
              <div className="flex-1 min-w-[200px] flex items-center gap-2 rounded-full border border-[#e0e3e7] bg-white focus-within:border-[#74a4e4] px-4 py-2">
                <Search className="h-4 w-4 text-[#828485] shrink-0" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search restaurants, dishes, spicy, mild…"
                  aria-label="Search restaurants and dishes"
                  className="flex-1 text-sm text-[#1f1f1f] outline-none bg-transparent"
                />
              </div>

              <div className="grid grid-cols-3 sm:flex gap-2">
                <input
                  type="number"
                  min={0}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  placeholder="Max ₹"
                  aria-label="Maximum dish price"
                  className="w-full sm:w-24 rounded-full border border-[#e0e3e7] bg-white px-3.5 py-2 text-xs text-[#1f1f1f] outline-none focus:border-[#0d55d4]"
                />
                <input
                  type="number"
                  step="0.1"
                  min="1"
                  max="5"
                  value={minRating}
                  onChange={(e) => setMinRating(e.target.value)}
                  placeholder="Min ★"
                  aria-label="Minimum rating"
                  className="w-full sm:w-24 rounded-full border border-[#e0e3e7] bg-white px-3.5 py-2 text-xs text-[#1f1f1f] outline-none focus:border-[#0d55d4]"
                />
                <input
                  type="number"
                  min={0}
                  value={maxEta}
                  onChange={(e) => setMaxEta(e.target.value)}
                  placeholder="Max ETA"
                  aria-label="Maximum delivery minutes"
                  className="w-full sm:w-24 rounded-full border border-[#e0e3e7] bg-white px-3.5 py-2 text-xs text-[#1f1f1f] outline-none focus:border-[#0d55d4]"
                />
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="Sort restaurants"
                  className="flex-1 sm:flex-none rounded-full border border-[#e0e3e7] bg-white px-3.5 py-2 text-xs font-medium text-[#1f1f1f] outline-none focus:border-[#0d55d4] cursor-pointer"
                >
                  <option value="rating">Sort: Rating</option>
                  <option value="eta">Sort: Delivery Time</option>
                  <option value="price">Sort: Price Low–High</option>
                </select>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-[#0d55d4] hover:bg-[#07327c] text-white text-xs font-medium cursor-pointer transition shrink-0"
                >
                  Apply
                </button>
              </div>
            </form>

            {/* Multi-select cuisines + controls */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCuisines([])}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer ${
                  selectedCuisines.length === 0
                    ? 'bg-[#0d55d4]/10 border-[#0d55d4]/40 text-[#07327c]'
                    : 'bg-white border-[#e0e3e7] text-[#5f6368] hover:bg-[#f0f4f9]'
                }`}
              >
                All Cuisines
              </button>
              {CUISINES.map((c) => {
                const active = selectedCuisines.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleCuisine(c)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer ${
                      active
                        ? 'bg-[#0d55d4]/10 border-[#0d55d4]/40 text-[#07327c]'
                        : 'bg-white border-[#e0e3e7] text-[#5f6368] hover:bg-[#f0f4f9]'
                    }`}
                  >
                    {active ? '✓ ' : ''}
                    {c}
                  </button>
                );
              })}

              <div className="ml-auto flex flex-wrap items-center gap-3 pt-1 sm:pt-0">
                <label className="inline-flex items-center gap-1.5 text-xs text-[#5f6368] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeClosed}
                    onChange={(e) => setIncludeClosed(e.target.checked)}
                    className="accent-[#0d55d4]"
                  />
                  Include closed
                </label>

                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#f0f4f9] hover:bg-[#e8eef7] text-[11px] font-medium text-[#07327c] transition cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Clear ({activeFilterCount})
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-[#b3261e] flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-16 text-sm text-[#5f6368] gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-[#0d55d4]" />
            Loading restaurants…
          </div>
        ) : displayedRestaurants.length === 0 ? (
          <div className="rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] py-14 px-6 text-center space-y-3">
            <div className="mx-auto h-11 w-11 rounded-2xl bg-white border border-[#e0e3e7] flex items-center justify-center text-[#0d55d4]">
              <Store className="h-5 w-5" />
            </div>
            <div className="text-sm font-medium text-[#1f1f1f]">
              {mode === 'favourites'
                ? 'No favourites yet'
                : 'No restaurants match your current filters'}
            </div>
            <p className="text-xs text-[#5f6368] max-w-sm mx-auto">
              {mode === 'favourites'
                ? 'Tap the heart icon on any restaurant card to save it here.'
                : 'Try raising your max price, widening delivery ETA, or clearing filters.'}
            </p>
            {mode !== 'favourites' && activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0d55d4] hover:bg-[#07327c] text-white text-xs font-medium transition cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {displayedRestaurants.map((r) => {
              const isFav = favouriteIds.has(r.id);
              const { Icon: CuisineIcon, bg, iconColor } = getCuisineVisual(r.cuisine);
              return (
                <div
                  key={r.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openMenu(r.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void openMenu(r.id);
                    }
                  }}
                  className={`group rounded-3xl border bg-white overflow-hidden flex flex-col justify-between transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d55d4] ${
                    r.is_open
                      ? 'border-[#e0e3e7] hover:border-[#74a4e4] hover:shadow-md'
                      : 'border-[#e0e3e7] opacity-80'
                  }`}
                >
                  {/* Clean zero-latency visual cuisine header thumbnail */}
                  <div
                    className={`relative h-24 bg-gradient-to-br ${bg} px-4 py-3 flex items-start justify-between`}
                  >
                    <div
                      className={`h-11 w-11 rounded-2xl bg-white/90 border border-white flex items-center justify-center shadow-xs ${
                        !r.is_open ? 'grayscale opacity-75' : ''
                      }`}
                    >
                      <CuisineIcon className={`h-5 w-5 ${iconColor}`} />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                          r.is_open
                            ? 'bg-white/90 border-emerald-200 text-emerald-700'
                            : 'bg-white/95 border-red-200 text-[#b3261e]'
                        }`}
                      >
                        {r.is_open ? 'Open' : 'Closed'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => toggleFav(e, r.id)}
                        className="h-7 w-7 rounded-full bg-white/90 hover:bg-white border border-[#e0e3e7] flex items-center justify-center transition cursor-pointer"
                        aria-label={isFav ? 'Remove favourite' : 'Save favourite'}
                      >
                        <Heart
                          className={`h-3.5 w-3.5 transition ${
                            isFav
                              ? 'text-[#0d55d4] fill-[#0d55d4] scale-110'
                              : 'text-[#828485] hover:text-[#0d55d4]'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Card body */}
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#1f1f1f] group-hover:text-[#0d55d4] transition">
                          {r.name}
                        </h3>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#f0f4f9] text-[#1f1f1f] text-[11px] font-medium shrink-0">
                          <Star className="h-3 w-3 text-amber-500 fill-amber-500" />
                          {r.rating}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-[#5f6368]">
                        <span>{r.cuisine}</span>
                        {typeof r.distance_km === 'number' && (
                          <>
                            <span className="text-[#b7b9bc]">·</span>
                            <span className="inline-flex items-center gap-0.5">
                              <MapPin className="h-3 w-3" />
                              {r.distance_km} km
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 mt-3 text-[11px]">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#f8fafd] border border-[#e0e3e7] text-[#5f6368]">
                          <Clock className="h-3 w-3" />
                          {formatEtaRange(r.eta_minutes)}
                        </span>
                        {typeof r.safe_dish_count === 'number' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-700 font-medium">
                            <ShieldCheck className="h-3 w-3" />
                            {r.safe_dish_count} {profile.diet === 'nonveg' ? 'safe' : profile.diet}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] pt-2.5 border-t border-[#e0e3e7]">
                      <span className="text-[#5f6368] font-medium">
                        {r.min_dish_price ? `From ₹${r.min_dish_price}` : `Band ${r.price_band}`}
                      </span>
                      <span className="text-[#0d55d4] font-semibold">
                        {r.is_open ? 'View menu →' : 'Currently closed'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
