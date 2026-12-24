import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  User as UserIcon,
} from 'lucide-react';
import * as api from '../../api';
import type { UserProfile } from '../../types';

const ALLERGEN_OPTIONS = ['peanut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish', 'tree_nut'];
const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];

interface ProfileViewProps {
  token: string;
  profile: UserProfile;
  onUpdated: (profile: UserProfile) => void;
}

function getInitials(name: string, email: string): string {
  const source = name.trim() || email.trim() || 'U';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function ProfileView({ token, profile, onUpdated }: ProfileViewProps) {
  const [name, setName] = useState(profile.name);
  const [city, setCity] = useState(profile.city);
  const [address, setAddress] = useState(profile.address_line);
  const [diet, setDiet] = useState<UserProfile['diet']>(profile.diet);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [budget, setBudget] = useState(profile.default_budget_inr);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwSavedMsg, setPwSavedMsg] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  const isSandboxAccount = profile.email.endsWith('@twiggy.internal');

  useEffect(() => {
    setName(profile.name);
    setCity(profile.city);
    setAddress(profile.address_line);
    setDiet(profile.diet);
    setAllergens(profile.allergens);
    setBudget(profile.default_budget_inr);
  }, [profile]);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    setError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Full name cannot be empty.');
      return;
    }
    const numBudget = Number(budget);
    if (!Number.isInteger(numBudget) || numBudget < 50 || numBudget > 100000) {
      setError('Default budget must be a whole number between ₹50 and ₹100,000.');
      return;
    }
    setSaving(true);
    try {
      const updated = await api.updateProfile(token, {
        name: trimmedName,
        city,
        address_line: address,
        diet,
        allergens,
        default_budget_inr: numBudget,
      });
      onUpdated(updated);
      setSavedMsg('Profile and dietary preferences saved.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwSavedMsg(null);
    setPwError(null);

    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setPwError('New password must be different from your current password.');
      return;
    }

    setPwSaving(true);
    try {
      const res = await api.changePassword(token, {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setPwSavedMsg(res.message || 'Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwError((err as Error).message);
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 py-6 bg-white">
      <div className="max-w-2xl mx-auto space-y-5">
        <div>
          <h2 className="text-2xl font-semibold text-[#1f1f1f]">My Profile &amp; Preferences</h2>
          <p className="text-sm text-[#5f6368] mt-0.5">
            Update your account details, password, and dietary safety preferences.
          </p>
        </div>

        {/* Account Summary Header */}
        <div className="rounded-3xl border border-[#e0e3e7] bg-[#f8fafd] p-5 flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-[#0d55d4] text-white font-semibold text-lg flex items-center justify-center shrink-0">
            {getInitials(profile.name, profile.email)}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-semibold text-[#1f1f1f] truncate">{profile.name}</h3>
            <p className="text-xs text-[#5f6368] flex items-center gap-1.5 truncate mt-0.5">
              <Mail className="h-3.5 w-3.5 shrink-0" />
              {profile.email}
            </p>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
            <span className="px-2.5 py-1 rounded-full bg-white border border-[#e0e3e7] text-[11px] font-semibold uppercase text-[#07327c]">
              {profile.diet}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-white border border-[#e0e3e7] text-[11px] font-medium text-[#5f6368]">
              {profile.city}
            </span>
          </div>
        </div>

        {/* Profile & Preferences Form */}
        <form
          onSubmit={handleSave}
          className="rounded-3xl border border-[#e0e3e7] bg-white p-6 space-y-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1f1f1f]">
            <UserIcon className="h-4 w-4 text-[#0d55d4]" />
            Personal Details &amp; Preferences
          </div>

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
              <span>Full Name</span>
              <input
                required
                minLength={1}
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4]"
              />
            </label>
            <label className="text-xs font-medium text-[#5f6368] space-y-1.5">
              <span>Email (read-only)</span>
              <input
                disabled
                value={profile.email}
                className="w-full rounded-xl bg-[#f0f4f9] border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#5f6368] cursor-not-allowed"
              />
            </label>
          </div>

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
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </form>

        {/* Change Password Form */}
        <form
          onSubmit={handlePasswordChange}
          className="rounded-3xl border border-[#e0e3e7] bg-white p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1f1f1f]">
              <KeyRound className="h-4 w-4 text-[#0d55d4]" />
              Change Password
            </div>
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs text-[#5f6368] hover:text-[#1f1f1f] cursor-pointer"
            >
              {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showPasswords ? 'Hide' : 'Show'}
            </button>
          </div>

          {isSandboxAccount && (
            <div className="rounded-2xl border border-[#74a4e4]/40 bg-[#f0f4f9] p-3 text-xs text-[#07327c]">
              You&apos;re using an instant sandbox profile generated without a user-chosen password.
              Create an account with email &amp; password to use password login.
            </div>
          )}

          {pwError && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-[#b3261e] flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {pwError}
            </div>
          )}
          {pwSavedMsg && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {pwSavedMsg}
            </div>
          )}

          <label className="text-xs font-medium text-[#5f6368] space-y-1.5 block">
            <span>Current Password</span>
            <input
              required
              disabled={isSandboxAccount}
              type={showPasswords ? 'text' : 'password'}
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
              className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4] disabled:opacity-50"
            />
          </label>

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="text-xs font-medium text-[#5f6368] space-y-1.5">
              <span>New Password</span>
              <input
                required
                disabled={isSandboxAccount}
                minLength={8}
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 characters"
                className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4] disabled:opacity-50"
              />
            </label>
            <label className="text-xs font-medium text-[#5f6368] space-y-1.5">
              <span>Confirm New Password</span>
              <input
                required
                disabled={isSandboxAccount}
                minLength={8}
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-xl bg-[#f8fafd] border border-[#e0e3e7] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:border-[#0d55d4] disabled:opacity-50"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={pwSaving || isSandboxAccount}
            className="px-6 py-2.5 rounded-full bg-[#0d55d4] hover:bg-[#07327c] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 transition cursor-pointer disabled:cursor-not-allowed"
          >
            {pwSaving && <Loader2 className="h-4 w-4 animate-spin" />}
            {pwSaving ? 'Updating Password…' : 'Update Password'}
          </button>
        </form>
      </div>
    </div>
  );
}
