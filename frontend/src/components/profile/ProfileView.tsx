import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import * as api from '../../api';
import type { UserProfile } from '../../types';

const ALLERGEN_OPTIONS = ['peanut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish', 'tree_nut'];
const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];

interface ProfileViewProps {
  token: string;
  profile: UserProfile;
  onUpdated: (profile: UserProfile) => void;
}

export function ProfileView({ token, profile, onUpdated }: ProfileViewProps) {
  const [city, setCity] = useState(profile.city);
  const [address, setAddress] = useState(profile.address_line);
  const [diet, setDiet] = useState<UserProfile['diet']>(profile.diet);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [budget, setBudget] = useState(profile.default_budget_inr);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    setError(null);
    const numBudget = Number(budget);
    if (!Number.isInteger(numBudget) || numBudget < 50 || numBudget > 100000) {
      setError('Default budget must be a whole number between ₹50 and ₹100,000.');
      return;
    }
    setSaving(true);
    try {
      const updated = await api.updateProfile(token, {
        city,
        address_line: address,
        diet,
        allergens,
        default_budget_inr: numBudget,
      });
      onUpdated(updated);
      setSavedMsg('Dietary preferences and delivery profile saved.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 py-6">
      <div className="max-w-2xl mx-auto space-y-5">
        <div>
          <h2 className="text-2xl font-semibold text-[#1f1f1f]">My Profile &amp; Preferences</h2>
          <p className="text-sm text-[#5f6368] mt-0.5">
            Changes apply immediately to both manual ordering and Genie recommendations.
          </p>
        </div>

        <form
          onSubmit={handleSave}
          className="rounded-3xl border border-[#e0e3e7] bg-white p-6 space-y-5"
        >
          {error && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-[#b3261e] flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}
          {savedMsg && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {savedMsg}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="text-xs font-medium text-[#5f6368] space-y-1.5">
              <span>City</span>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] px-3 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4]"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-[#5f6368] space-y-1.5">
              <span>Diet</span>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as UserProfile['diet'])}
                className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] px-3 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4]"
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </label>
          </div>

          <label className="text-xs font-medium text-[#5f6368] space-y-1.5 block">
            <span>Delivery Address</span>
            <input
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4]"
            />
          </label>

          <div>
            <span className="text-xs font-medium text-[#5f6368] block mb-2">Allergen Shield</span>
            <div className="flex flex-wrap gap-2">
              {ALLERGEN_OPTIONS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer ${
                      active
                        ? 'bg-[#0d55d4]/10 border-[#0d55d4]/40 text-[#07327c]'
                        : 'bg-[#f8fafd] border-[#e0e3e7] text-[#5f6368] hover:bg-[#f0f4f9]'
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
              type="number"
              min={50}
              max={100000}
              step={50}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4]"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-full bg-[#0d55d4] hover:bg-[#07327c] disabled:opacity-60 text-white text-sm font-medium inline-flex items-center gap-2 transition cursor-pointer"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? 'Saving…' : 'Save Preferences'}
          </button>
        </form>
      </div>
    </div>
  );
}

