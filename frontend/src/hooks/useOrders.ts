import { useCallback, useEffect, useState } from 'react';
import type { OrderRecord } from '../types';

export const ORDERS_CACHE_KEY = 'twiggy_orders_cache';

function loadCachedOrders(): OrderRecord[] {
  try {
    const raw = localStorage.getItem(ORDERS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OrderRecord[]) : [];
  } catch {
    return [];
  }
}

export function useOrders(token: string | null) {
  const [orders, setOrders] = useState<OrderRecord[]>(() => (token ? loadCachedOrders() : []));
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(() => {
    if (!token) return null;
    const cached = loadCachedOrders();
    return cached.length > 0 && cached[0].status !== 'CANCELLED' ? cached[0] : null;
  });

  useEffect(() => {
    if (!token) return;
    try {
      localStorage.setItem(ORDERS_CACHE_KEY, JSON.stringify(orders.slice(0, 30)));
    } catch {
      // ignore storage quota errors
    }
  }, [orders, token]);

  const resetOrdersState = useCallback(() => {
    localStorage.removeItem(ORDERS_CACHE_KEY);
    setOrders([]);
    setActiveOrder(null);
  }, []);

  return {
    orders,
    setOrders,
    activeOrder,
    setActiveOrder,
    resetOrdersState,
  };
}

