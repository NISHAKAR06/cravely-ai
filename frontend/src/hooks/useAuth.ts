import { useCallback, useEffect, useState } from 'react';
import type { UserProfile } from '../types';

export const TOKEN_KEY = 'twiggy_token';
export const PROFILE_CACHE_KEY = 'twiggy_profile_cache';

function loadCachedProfile(): UserProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_CACHE_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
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

