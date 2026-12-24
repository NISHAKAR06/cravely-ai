import { useCallback, useEffect, useState } from 'react';
import type { CartState, OrderPreview } from '../types';

export const CART_CACHE_KEY = 'twiggy_cart_cache';

function loadCachedCart(): CartState | null {
  try {
    const raw = localStorage.getItem(CART_CACHE_KEY);
    return raw ? (JSON.parse(raw) as CartState) : null;
  } catch {
    return null;
  }
}

export function useCart(token: string | null) {
  const [cart, setCart] = useState<CartState | null>(() => (token ? loadCachedCart() : null));
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !cart) return;
    try {
      localStorage.setItem(CART_CACHE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart, token]);

  const resetCartState = useCallback(() => {
    localStorage.removeItem(CART_CACHE_KEY);
    setCart(null);
    setPreview(null);
    setHighValueAck(false);
    setPreviewNotice(null);
  }, []);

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

