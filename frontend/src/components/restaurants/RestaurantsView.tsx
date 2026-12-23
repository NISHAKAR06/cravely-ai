import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Flame,
  Heart,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import * as api from '../../api';
import type { CartState, MenuResponse, RestaurantSummary, UserProfile } from '../../types';

const CUISINES = [
  'All',
  'Biryani',
  'Chinese',
  'Desserts',
  'Healthy',
  'North Indian',
  'Seafood',
  'South Indian',
  'Street Food',
];

interface RestaurantsViewProps {
  token: string;
  profile: UserProfile;
  mode: 'home' | 'restaurants' | 'favourites';
  onCartUpdated: (cart: CartState) => void;
  onOpenChat: (initialPrompt?: string) => void;
}

export function RestaurantsView({
  token,
  profile,
  mode,
  onCartUpdated,
  onOpenChat,
}: RestaurantsViewProps) {
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [favouriteIds, setFavouriteIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('All');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [minRating, setMinRating] = useState<string>('');
  const [maxEta, setMaxEta] = useState<string>('');
  const [includeClosed, setIncludeClosed] = useState(false);

  // Menu detail state
  const [selectedMenu, setSelectedMenu] = useState<MenuResponse | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [onlySafe, setOnlySafe] = useState(true);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadList = async () => {
    setLoading(true);
    setError(null);
    try {
      const [favOutcome, restOutcome] = await Promise.allSettled([
        api.listFavourites(token),
        mode === 'favourites'
          ? Promise.resolve(null)
          : api.searchRestaurants(token, {
              query: query.trim() || undefined,
              city: profile.city,
              cuisine: cuisine !== 'All' ? cuisine : undefined,
              max_price: maxPrice ? Number(maxPrice) : undefined,
              min_rating: minRating ? Number(minRating) : undefined,
              max_eta_minutes: maxEta ? Number(maxEta) : undefined,
              include_closed: includeClosed,
              limit: mode === 'home' ? 12 : 30,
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
    loadList();
  }, [mode, profile.city, cuisine, includeClosed]);

  const openMenu = async (restaurantId: string) => {
    setMenuLoading(true);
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
    const displayedDishes = onlySafe
      ? selectedMenu.dishes.filter((d) => d.is_safe_for_user)
      : selectedMenu.dishes;

    return (
      <div className="flex-1 overflow-y-auto px-6 py-6">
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
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-[#b3261e] flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {toast && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 font-medium">
              {toast}
            </div>
          )}

          <div className="rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-semibold text-[#1f1f1f]">{rest.name}</h2>
                <p className="text-sm text-[#5f6368] mt-1">
                  {rest.cuisine} · {rest.city} · {rest.open_hours}
                </p>
                {rest.description_plain && (
                  <p className="text-xs text-[#5f6368] mt-2">{rest.description_plain}</p>
                )}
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
                {profile.allergens.length > 0 && ` · No ${profile.allergens.join(', ')}`}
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

          <div className="grid sm:grid-cols-2 gap-3.5">
            {displayedDishes.length === 0 ? (
              <div className="col-span-full text-center py-10 text-sm text-[#828485]">
                No dishes match the current safety filter.
              </div>
            ) : (
              displayedDishes.map((d) => (
                <div
                  key={d.id}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                    d.is_safe_for_user
                      ? 'border-[#e0e3e7] bg-white'
                      : 'border-red-100 bg-red-50/40 opacity-80'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#1f1f1f]">{d.name}</h3>
                      <span className="text-sm font-semibold text-[#1f1f1f] shrink-0">
                        ₹{d.price}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[11px]">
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
                        {d.eta_minutes}m
                      </span>
                    </div>
                    {d.allergens.length > 0 && (
                      <p className="text-[11px] text-[#828485] mt-2">
                        Allergens: {d.allergens.join(', ')}
                      </p>
                    )}
                    {!d.is_safe_for_user && d.blocked_reasons.length > 0 && (
                      <p className="text-[11px] text-[#b3261e] mt-1.5">
                        {d.blocked_reasons.join(' ')}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!d.is_safe_for_user || addingDishId === d.id}
                    onClick={() => handleAddDish(d.id, d.name)}
                    className="w-full py-2 rounded-full bg-[#0d55d4] hover:bg-[#07327c] disabled:bg-[#e0e3e7] disabled:text-[#828485] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed"
                  >
                    {addingDishId === d.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    {d.is_safe_for_user ? 'Add to Cart' : 'Blocked by Safety Profile'}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-6 py-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Hero / Header */}
        {mode === 'home' ? (
          <div className="rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] p-7 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-[28px] font-semibold tracking-tight text-[#1f1f1f]">
                Fresh food in <span className="text-[#0d55d4]">{profile.city}</span>
              </h2>
              <p className="text-sm text-[#5f6368] mt-1">
                Browse menus manually or ask Genie to build your meal safely within ₹
                {profile.default_budget_inr}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenChat(`Find spicy ${profile.diet} food under ₹${profile.default_budget_inr}`)}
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
                : 'Real-time dataset availability filtered by your safety profile.'}
            </p>
          </div>
        )}

        {/* Search & Filters (Home & Restaurants) */}
        {mode !== 'favourites' && (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadList();
              }}
              className="flex flex-wrap gap-2.5"
            >
              <div className="flex-1 min-w-[220px] flex items-center gap-2 rounded-full border border-[#e0e3e7] bg-white px-4 py-2">
                <Search className="h-4 w-4 text-[#828485]" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search restaurants, dishes, spicy, mild…"
                  className="flex-1 text-sm text-[#1f1f1f] outline-none bg-transparent"
                />
              </div>
              <input
                type="number"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Max ₹"
                className="w-24 rounded-full border border-[#e0e3e7] bg-white px-3.5 py-2 text-xs text-[#1f1f1f] outline-none focus:border-[#0d55d4]"
              />
              <input
                type="number"
                step="0.1"
                min="1"
                max="5"
                value={minRating}
                onChange={(e) => setMinRating(e.target.value)}
                placeholder="Min ★"
                className="w-24 rounded-full border border-[#e0e3e7] bg-white px-3.5 py-2 text-xs text-[#1f1f1f] outline-none focus:border-[#0d55d4]"
              />
              <input
                type="number"
                value={maxEta}
                onChange={(e) => setMaxEta(e.target.value)}
                placeholder="Max ETA"
                className="w-24 rounded-full border border-[#e0e3e7] bg-white px-3.5 py-2 text-xs text-[#1f1f1f] outline-none focus:border-[#0d55d4]"
              />
              <button
                type="submit"
                className="px-5 py-2 rounded-full bg-[#0d55d4] hover:bg-[#07327c] text-white text-xs font-medium cursor-pointer transition"
              >
                Apply
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              {CUISINES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCuisine(c)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer ${
                    cuisine === c
                      ? 'bg-[#0d55d4]/10 border-[#0d55d4]/40 text-[#07327c]'
                      : 'bg-white border-[#e0e3e7] text-[#5f6368] hover:bg-[#f0f4f9]'
                  }`}
                >
                  {c}
                </button>
              ))}
              <label className="ml-auto inline-flex items-center gap-1.5 text-xs text-[#5f6368] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeClosed}
                  onChange={(e) => setIncludeClosed(e.target.checked)}
                  className="accent-[#0d55d4]"
                />
                Include closed
              </label>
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
        ) : restaurants.length === 0 ? (
          <div className="rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] py-14 text-center text-sm text-[#5f6368]">
            {mode === 'favourites'
              ? 'No favourites yet. Tap the heart icon on any restaurant to save it.'
              : 'No restaurants match those filters.'}
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {restaurants.map((r) => {
              const isFav = favouriteIds.has(r.id);
              return (
                <div
                  key={r.id}
                  onClick={() => openMenu(r.id)}
                  className="group rounded-2xl border border-[#e0e3e7] bg-white hover:border-[#74a4e4] hover:shadow-md p-4 flex flex-col justify-between gap-3 transition cursor-pointer"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#1f1f1f] group-hover:text-[#0d55d4] transition">
                        {r.name}
                      </h3>
                      <button
                        type="button"
                        onClick={(e) => toggleFav(e, r.id)}
                        className="p-1 rounded-full hover:bg-[#f0f4f9] cursor-pointer"
                        aria-label={isFav ? 'Remove favourite' : 'Save favourite'}
                      >
                        <Heart
                          className={`h-4 w-4 ${
                            isFav ? 'text-[#0d55d4] fill-[#0d55d4]' : 'text-[#b7b9bc]'
                          }`}
                        />
                      </button>
                    </div>
                    <p className="text-xs text-[#5f6368] mt-0.5">{r.cuisine}</p>
                    <div className="flex flex-wrap items-center gap-2 mt-3 text-[11px]">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#f0f4f9] text-[#1f1f1f] font-medium">
                        <Star className="h-3 w-3 text-amber-500 fill-amber-500" />
                        {r.rating}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#f8fafd] border border-[#e0e3e7] text-[#5f6368]">
                        <Clock className="h-3 w-3" />
                        {r.eta_minutes} min
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-medium ${
                          r.is_open ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-[#b3261e]'
                        }`}
                      >
                        {r.is_open ? 'Open' : 'Closed'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#828485] pt-2 border-t border-[#e0e3e7]">
                    <span>
                      {r.min_dish_price ? `From ₹${r.min_dish_price}` : `Price band ${r.price_band}`}
                    </span>
                    <span className="text-[#0d55d4] font-medium">View menu →</span>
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

