import { useCallback, useEffect, useRef, useState } from 'react';
import type { CartState, OrderPreview } from '../types';

export function cartCacheKey(userId: string): string {
  return `twiggy_cart_cache:${userId}`;
}

function loadCachedCart(userId: string | null): CartState | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(cartCacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CartState>;
    if (!parsed || typeof parsed.empty !== 'boolean' || !Array.isArray(parsed.items)) {
      return null;
    }
    return parsed as CartState;
  } catch {
    return null;
  }
}

export function useCart(token: string | null, userId: string | null) {
  const [cart, setCart] = useState<CartState | null>(() =>
    token && userId ? loadCachedCart(userId) : null
  );
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);
  const lastUserIdRef = useRef<string | null>(userId);

  // Isolate cart strictly per authenticated user without wiping live state on null -> userId
  useEffect(() => {
    if (!token) {
      lastUserIdRef.current = null;
      setCart(null);
      setPreview(null);
      setHighValueAck(false);
      setPreviewNotice(null);
      return;
    }
    if (userId && lastUserIdRef.current !== userId) {
      const switchedUser = lastUserIdRef.current !== null;
      lastUserIdRef.current = userId;
      const cached = loadCachedCart(userId);
      if (switchedUser) {
        setPreview(null);
        setHighValueAck(false);
        setPreviewNotice(null);
        setCart(cached);
      } else if (cached) {
        setCart((prev) => prev ?? cached);
      }
    }
  }, [token, userId]);

  useEffect(() => {
    if (!token || !userId || !cart) return;
    try {
      localStorage.setItem(cartCacheKey(userId), JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart, token, userId]);

  const resetCartState = useCallback(() => {
    if (userId) {
      localStorage.removeItem(cartCacheKey(userId));
    }
    localStorage.removeItem('twiggy_cart_cache');
    setCart(null);
    setPreview(null);
    setHighValueAck(false);
    setPreviewNotice(null);
  }, [userId]);

  return {
    cart,
    setCart,
    preview,
    setPreview,
    highValueAck,
    setHighValueAck,
    cartBusy,
    setCartBusy,
    previewNotice,
    setPreviewNotice,
    resetCartState,
  };
}
