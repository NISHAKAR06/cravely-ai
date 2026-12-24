import { useCallback, useEffect, useRef, useState } from 'react';
import type { OrderRecord } from '../types';

export const TERMINAL_ORDER_STATUSES = new Set(['DELIVERED', 'CANCELLED']);

export function isActiveOrderStatus(status: string): boolean {
  return Boolean(status) && !TERMINAL_ORDER_STATUSES.has(status.toUpperCase());
}

/** Return the most recent genuinely active order (never DELIVERED or CANCELLED). */
export function findActiveOrder(orders: OrderRecord[]): OrderRecord | null {
  for (const order of orders) {
    if (order && typeof order.status === 'string' && isActiveOrderStatus(order.status)) {
      return order;
    }
  }
  return null;
}

export function ordersCacheKey(userId: string): string {
  return `twiggy_orders_cache:${userId}`;
}

function loadCachedOrders(userId: string | null): OrderRecord[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(ordersCacheKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OrderRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.order_id === 'string' &&
        typeof item.status === 'string'
    );
  } catch {
    return [];
  }
}

export function useOrders(token: string | null, userId: string | null) {
  const [orders, setOrders] = useState<OrderRecord[]>(() =>
    token && userId ? loadCachedOrders(userId) : []
  );
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(() => {
    if (!token || !userId) return null;
    return findActiveOrder(loadCachedOrders(userId));
  });
  const lastUserIdRef = useRef<string | null>(userId);

  // Re-initialize strictly when switching users without wiping live state on null -> userId
  useEffect(() => {
    if (!token) {
      lastUserIdRef.current = null;
      setOrders([]);
      setActiveOrder(null);
      return;
    }
    if (userId && lastUserIdRef.current !== userId) {
      const switchedUser = lastUserIdRef.current !== null;
      lastUserIdRef.current = userId;
      const cached = loadCachedOrders(userId);
      if (switchedUser) {
        setOrders(cached);
        setActiveOrder(findActiveOrder(cached));
      } else if (cached.length > 0) {
        setOrders((prev) => (prev.length > 0 ? prev : cached));
        setActiveOrder((prev) => prev ?? findActiveOrder(cached));
      }
    }
  }, [token, userId]);

  useEffect(() => {
    if (!token || !userId) return;
    try {
      localStorage.setItem(ordersCacheKey(userId), JSON.stringify(orders.slice(0, 30)));
    } catch {
      // ignore storage quota errors
    }
  }, [orders, token, userId]);

  const resetOrdersState = useCallback(() => {
    if (userId) {
      localStorage.removeItem(ordersCacheKey(userId));
    }
    localStorage.removeItem('twiggy_orders_cache');
    setOrders([]);
    setActiveOrder(null);
  }, [userId]);

  return {
    orders,
    setOrders,
    activeOrder,
    setActiveOrder,
    resetOrdersState,
  };
}
