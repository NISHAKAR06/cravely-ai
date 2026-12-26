import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  Users,
} from 'lucide-react';
import * as api from '../../api';
import type { CartState, GroupOrderRecord } from '../../types';
import { BrandMark } from '../BrandMark';

interface GroupOrderPageProps {
  shareCode: string;
  token: string | null;
  defaultName?: string;
  onBack: () => void;
  onImportedToCart: (cart: CartState) => void;
}

const PARTICIPANT_NAME_KEY = 'twiggy_group_participant_name';

export function GroupOrderPage({
  shareCode,
  token,
  defaultName = '',
  onBack,
  onImportedToCart,
}: GroupOrderPageProps) {
  const [group, setGroup] = useState<GroupOrderRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [search, setSearch] = useState('');
  const [participantName, setParticipantName] = useState<string>(() => {
    try {
      return localStorage.getItem(PARTICIPANT_NAME_KEY) || defaultName;
    } catch {
      return defaultName;
    }
  });

  useEffect(() => {
    if (!participantName && defaultName) {
      setParticipantName(defaultName);
    }
  }, [defaultName, participantName]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await api.getGroupOrder(shareCode, token);
      setGroup(data);
    } catch (err) {
      setError((err as Error).message || 'Could not load group order.');
    } finally {
      setLoading(false);
    }
  }, [shareCode, token]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/group/${shareCode}` : `/group/${shareCode}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Could not copy link automatically. Please copy the URL from your browser.');
    }
  };

  const handleAddDish = async (dishId: string) => {
    const clean = participantName.trim();
    if (!clean) {
      setError('Please enter your name first before adding a dish.');
      return;
    }
    try {
      localStorage.setItem(PARTICIPANT_NAME_KEY, clean);
    } catch {
      // ignore
    }
    setBusyId(dishId);
    setError(null);
    try {
      const updated = await api.addGroupOrderItem(shareCode, clean, dishId, 1);
      setGroup(updated);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    setBusyId(itemId);
    setError(null);
    try {
      const updated = await api.removeGroupOrderItem(shareCode, itemId);
      setGroup(updated);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleImport = async () => {
    if (!token) return;
    setBusyId('__import__');
    setError(null);
    try {
      const res = await api.importGroupOrderToCart(token, shareCode);
      if (res.cart) {
        onImportedToCart(res.cart);
      }
      onBack();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async () => {
    if (!token) return;
    setBusyId('__cancel__');
    setError(null);
    try {
      const updated = await api.cancelGroupOrder(token, shareCode);
      setGroup(updated);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const filteredMenu = useMemo(() => {
    const list = group?.menu ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((d) => d.name.toLowerCase().includes(q));
  }, [group?.menu, search]);

  const isOpen = group?.status === 'OPEN';

  return (
    <div className="min-h-screen bg-[#f8fafd] flex flex-col">
      <header className="h-16 border-b border-[#e0e3e7] bg-white px-4 sm:px-6 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-full hover:bg-[#f0f4f9] text-[#5f6368] cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <BrandMark size="sm" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#1f1f1f] truncate">
              {group?.title || 'Group Order'}
            </div>
            <div className="text-[11px] text-[#5f6368] truncate">
              Shared link · Cravely AI · Twiggy Genie
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void load()}
            className="p-2 rounded-full hover:bg-[#f0f4f9] text-[#5f6368] cursor-pointer"
            aria-label="Refresh group order"
            title="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0d55d4] hover:bg-[#07327c] text-white text-xs font-medium transition cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy Link'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">
        {loading ? (
          <div className="py-20 flex items-center justify-center gap-2 text-sm text-[#5f6368]">
            <Loader2 className="h-4 w-4 animate-spin text-[#0d55d4]" />
            Loading group order…
          </div>
        ) : !group ? (
          <div className="max-w-md mx-auto rounded-3xl border border-[#e0e3e7] bg-white p-8 text-center space-y-3">
            <AlertTriangle className="h-6 w-6 text-[#b3261e] mx-auto" />
            <div className="text-base font-semibold text-[#1f1f1f]">Group order unavailable</div>
            <p className="text-xs text-[#5f6368]">{error || 'This share link does not exist.'}</p>
            <button
              type="button"
              onClick={onBack}
              className="px-4 py-2 rounded-full bg-[#0d55d4] text-white text-xs font-medium cursor-pointer"
            >
              Return Home
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left: Menu */}
            <div className="lg:col-span-2 space-y-4">
              {error && (
                <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#b3261e] flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <section className="rounded-3xl border border-[#e0e3e7] bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-semibold text-[#1f1f1f]">
                        {group.restaurant.name}
                      </h2>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                          isOpen
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-[#f0f4f9] text-[#5f6368] border border-[#e0e3e7]'
                        }`}
                      >
                        {group.status}
                      </span>
                    </div>
                    <p className="text-xs text-[#5f6368] mt-0.5">
                      {group.restaurant.cuisine} · {group.restaurant.city} · ⭐ {group.restaurant.rating.toFixed(1)}
                    </p>
                  </div>
                  <div className="text-[11px] text-[#5f6368]">
                    Expires {new Date(group.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>

                {isOpen && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#f0f4f9]">
                    <label className="text-xs font-medium text-[#5f6368] space-y-1">
                      <span>Your name</span>
                      <input
                        value={participantName}
                        onChange={(e) => setParticipantName(e.target.value)}
                        placeholder="e.g. Aarav"
                        maxLength={80}
                        className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] px-3 py-2 text-sm text-[#1f1f1f] outline-none focus:bg-white focus:border-[#0d55d4]"
                      />
                    </label>
                    <label className="text-xs font-medium text-[#5f6368] space-y-1">
                      <span>Search menu</span>
                      <div className="relative">
                        <Search className="h-3.5 w-3.5 text-[#828485] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="Find a dish…"
                          className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] pl-8 pr-3 py-2 text-sm text-[#1f1f1f] outline-none focus:bg-white focus:border-[#0d55d4]"
                        />
                      </div>
                    </label>
                  </div>
                )}
              </section>

              <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredMenu.map((dish) => {
                  const isVeg = dish.veg_type === 'veg';
                  return (
                    <div
                      key={dish.id}
                      className="rounded-2xl border border-[#e0e3e7] bg-white p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                              isVeg ? 'bg-emerald-600' : dish.veg_type === 'egg' ? 'bg-amber-500' : 'bg-red-600'
                            }`}
                            title={dish.veg_type}
                          />
                          <span className="text-sm font-medium text-[#1f1f1f] truncate">
                            {dish.name}
                          </span>
                        </div>
                        <div className="text-xs text-[#5f6368] mt-1">
                          ₹{dish.price} · spice {dish.spice_level}/5
                          {dish.jain_friendly ? ' · Jain' : ''}
                        </div>
                        {dish.allergens.length > 0 && (
                          <div className="text-[10px] text-[#828485] mt-0.5">
                            Contains: {dish.allergens.join(', ')}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={!isOpen || busyId === dish.id}
                        onClick={() => handleAddDish(dish.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#f0f4f9] hover:bg-[#0d55d4] hover:text-white disabled:opacity-40 text-xs font-medium text-[#07327c] transition cursor-pointer disabled:cursor-not-allowed shrink-0"
                      >
                        {busyId === dish.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Plus className="h-3 w-3" />
                        )}
                        Add
                      </button>
                    </div>
                  );
                })}
              </section>
            </div>

            {/* Right: Live Group Cart */}
            <aside className="space-y-4">
              <section className="rounded-3xl border border-[#e0e3e7] bg-white p-5 space-y-4 sticky top-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#1f1f1f] flex items-center gap-2">
                    <Users className="h-4 w-4 text-[#0d55d4]" />
                    Group Bag ({group.item_count})
                  </h3>
                  <span className="text-[11px] text-[#5f6368]">
                    {group.participants.length} {group.participants.length === 1 ? 'person' : 'people'}
                  </span>
                </div>

                {group.items.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#828485] space-y-2">
                    <ShoppingBag className="h-5 w-5 mx-auto text-[#b7b9bc]" />
                    <p>No items yet. Enter your name and add a dish from the menu.</p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {group.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-2 text-xs border-b border-[#f0f4f9] pb-2"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[#1f1f1f] truncate">
                            {item.quantity}× {item.dish_name}
                          </div>
                          <div className="text-[11px] text-[#5f6368]">
                            {item.participant_name} · ₹{item.line_total_inr}
                          </div>
                        </div>
                        {isOpen && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleRemoveItem(item.id)}
                            className="p-1 text-[#828485] hover:text-[#b3261e] cursor-pointer"
                            aria-label="Remove item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {group.items.length > 0 && (
                  <div className="space-y-1 text-xs pt-2 border-t border-[#e0e3e7]">
                    <div className="flex justify-between text-[#5f6368]">
                      <span>Subtotal</span>
                      <span>₹{group.subtotal_inr}</span>
                    </div>
                    <div className="flex justify-between text-[#5f6368]">
                      <span>Delivery fee</span>
                      <span>{group.delivery_fee_inr === 0 ? 'Free' : `₹${group.delivery_fee_inr}`}</span>
                    </div>
                    <div className="flex justify-between text-[#5f6368]">
                      <span>GST</span>
                      <span>₹{group.tax_inr}</span>
                    </div>
                    <div className="flex justify-between text-sm font-semibold text-[#1f1f1f] pt-1 border-t border-[#f0f4f9]">
                      <span>Total</span>
                      <span>₹{group.total_inr}</span>
                    </div>
                  </div>
                )}

                {group.is_host && isOpen && (
                  <div className="space-y-2 pt-2">
                    <button
                      type="button"
                      disabled={group.items.length === 0 || busyId === '__import__'}
                      onClick={handleImport}
                      className="w-full py-2.5 rounded-full bg-[#0d55d4] hover:bg-[#07327c] disabled:bg-[#b7b9bc] text-white text-xs font-medium flex items-center justify-center gap-2 transition cursor-pointer disabled:cursor-not-allowed"
                    >
                      {busyId === '__import__' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Import to My Cart &amp; Checkout
                    </button>
                    <button
                      type="button"
                      disabled={busyId === '__cancel__'}
                      onClick={handleCancel}
                      className="w-full py-2 rounded-full bg-[#f0f4f9] hover:bg-red-50 text-[#5f6368] hover:text-[#b3261e] text-xs font-medium transition cursor-pointer"
                    >
                      Cancel Group Order
                    </button>
                    <p className="text-[10px] text-[#828485] text-center leading-relaxed">
                      Importing checks your diet, allergen, and ₹2,000 safety rules before checkout.
                    </p>
                  </div>
                )}
              </section>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}

