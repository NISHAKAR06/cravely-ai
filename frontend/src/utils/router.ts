import type { NavPage } from '../types';

export type PublicRoute = '/' | '/login' | '/signup' | '/sandbox';
export type AuthTab = 'sandbox' | 'login' | 'signup';

const PAGE_TO_PATH: Record<NavPage, string> = {
  chat: '/app/chat',
  history: '/app/history',
  home: '/app/home',
  restaurants: '/app/restaurants',
  orders: '/app/orders',
  favourites: '/app/favourites',
  profile: '/app/profile',
};

const PATH_TO_PAGE: Record<string, NavPage> = {
  '/app': 'chat',
  '/app/chat': 'chat',
  '/app/history': 'history',
  '/app/home': 'home',
  '/app/restaurants': 'restaurants',
  '/app/orders': 'orders',
  '/app/favourites': 'favourites',
  '/app/profile': 'profile',
};

export function normalizePath(pathname: string): string {
  const cleaned = pathname.replace(/\/+$/, '');
  return cleaned === '' ? '/' : cleaned;
}

export function pathToNavPage(pathname: string): NavPage | null {
  return PATH_TO_PAGE[normalizePath(pathname)] ?? null;
}

export function navPageToPath(page: NavPage): string {
  return PAGE_TO_PATH[page] ?? '/app/chat';
}

export function pathToAuthTab(pathname: string): AuthTab | null {
  const p = normalizePath(pathname);
  if (p === '/login') return 'login';
  if (p === '/signup') return 'signup';
  if (p === '/sandbox') return 'sandbox';
  return null;
}

export function authTabToPath(tab: AuthTab): PublicRoute {
  if (tab === 'login') return '/login';
  if (tab === 'signup') return '/signup';
  return '/sandbox';
}

export function pathToGroupCode(pathname: string): string | null {
  const match = normalizePath(pathname).match(/^\/group\/([a-zA-Z0-9_-]{4,32})$/);
  return match ? match[1] : null;
}

export function isAppPath(pathname: string): boolean {
  const p = normalizePath(pathname);
  return p === '/app' || p.startsWith('/app/');
}

export function getSafeNextPath(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const next = params.get('next');
  if (next && isAppPath(next) && pathToNavPage(next)) {
    return normalizePath(next);
  }
  return null;
}

export function navigateTo(path: string, replace = false): void {
  if (typeof window === 'undefined') return;
  const current = window.location.pathname + window.location.search;
  if (current === path) return;
  if (replace) {
    window.history.replaceState({}, '', path);
  } else {
    window.history.pushState({}, '', path);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}

