import { useCallback, useEffect, useState } from 'react';
import type { UserProfile } from '../types';

export const TOKEN_KEY = 'twiggy_token';
export const PROFILE_CACHE_KEY = 'twiggy_profile_cache';

export function clearScopedCaches(userId?: string | null): void {
  try {
    const legacyKeys = [
      'twiggy_orders_cache',
      'twiggy_cart_cache',
      'twiggy_chat_messages',
      'twiggy_conversation_id',
    ];
    for (const k of legacyKeys) {
      localStorage.removeItem(k);
    }
    if (userId) {
      localStorage.removeItem(`twiggy_orders_cache:${userId}`);
      localStorage.removeItem(`twiggy_cart_cache:${userId}`);
      localStorage.removeItem(`twiggy_chat_messages:${userId}`);
      localStorage.removeItem(`twiggy_conversation_id:${userId}`);
    }
    // Sweep any leftover user-scoped keys on full logout
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith('twiggy_orders_cache:') ||
          k.startsWith('twiggy_cart_cache:') ||
          k.startsWith('twiggy_chat_messages:') ||
          k.startsWith('twiggy_conversation_id:'))
      ) {
        if (!userId || k.endsWith(`:${userId}`)) {
          toRemove.push(k);
        }
      }
    }
    for (const k of toRemove) localStorage.removeItem(k);
  } catch {
    // ignore storage access errors
  }
}

function loadCachedProfile(): UserProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    if (!parsed || typeof parsed.user_id !== 'string' || typeof parsed.email !== 'string') {
      return null;
    }
    return parsed as UserProfile;
  } catch {
    return null;
  }
}

export function useAuth() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [profile, setProfile] = useState<UserProfile | null>(() =>
    localStorage.getItem(TOKEN_KEY) ? loadCachedProfile() : null
  );
  const [profileLoading, setProfileLoading] = useState<boolean>(() =>
    Boolean(localStorage.getItem(TOKEN_KEY) && !loadCachedProfile())
  );

  useEffect(() => {
    if (!token || !profile) return;
    try {
      localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
    } catch {
      // ignore storage quota errors
    }
  }, [token, profile]);

  const setSession = useCallback((newToken: string, initialUser?: UserProfile) => {
    clearScopedCaches();
    localStorage.setItem(TOKEN_KEY, newToken);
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
  }, []);

  const clearSession = useCallback(() => {
    clearScopedCaches();
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(PROFILE_CACHE_KEY);
    setToken(null);
    setProfile(null);
    setProfileLoading(false);
  }, []);

  return {
    token,
    profile,
    setProfile,
    profileLoading,
    setProfileLoading,
    setSession,
    clearSession,
  };
}
