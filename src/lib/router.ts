import { useEffect, useState } from 'react';
import type { NavSection } from '../types';

export type AppRoute =
  | { kind: 'home' }
  | { kind: 'shop'; search: string }
  | { kind: 'product'; productId: string }
  | { kind: 'cart' }
  | { kind: 'checkout' }
  | { kind: 'login' }
  | { kind: 'signup' }
  | { kind: 'forgot-password' }
  | { kind: 'account'; tab: 'profile' | 'orders' | 'wishlist' }
  | { kind: 'admin'; section?: NavSection };

const VALID_ADMIN_SECTIONS = new Set<NavSection>([
  'dashboard',
  'orders',
  'products',
  'categories',
  'inventory',
  'customers',
  'suppliers',
  'purchases',
  'pos',
  'invoices',
  'reports',
  'settings',
]);

export function parseLocation(pathname: string, search: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';

  if (clean === '/') return { kind: 'home' };
  if (clean === '/shop') return { kind: 'shop', search };
  if (clean.startsWith('/product/')) {
    const productId = decodeURIComponent(clean.slice('/product/'.length));
    return { kind: 'product', productId };
  }
  if (clean === '/cart') return { kind: 'cart' };
  if (clean === '/checkout') return { kind: 'checkout' };
  if (clean === '/login') return { kind: 'login' };
  if (clean === '/signup') return { kind: 'signup' };
  if (clean === '/forgot-password') return { kind: 'forgot-password' };
  if (clean === '/account') return { kind: 'account', tab: 'profile' };
  if (clean === '/orders') return { kind: 'account', tab: 'orders' };
  if (clean === '/wishlist') return { kind: 'account', tab: 'wishlist' };

  if (clean === '/admin') return { kind: 'admin' };
  if (clean.startsWith('/admin/')) {
    const seg = clean.slice('/admin/'.length) as NavSection;
    if (VALID_ADMIN_SECTIONS.has(seg)) {
      return { kind: 'admin', section: seg };
    }
    return { kind: 'admin' };
  }

  return { kind: 'home' };
}

const ROUTE_EVENT = 'fsg:route-change';

export function navigateTo(path: string, options?: { replace?: boolean }) {
  if (typeof window === 'undefined') return;
  const target = path.startsWith('/') ? path : `/${path}`;
  if (`${window.location.pathname}${window.location.search}` === target) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (options?.replace) {
    window.history.replaceState({}, '', target);
  } else {
    window.history.pushState({}, '', target);
  }
  window.dispatchEvent(new Event(ROUTE_EVENT));
  window.scrollTo({ top: 0, behavior: 'auto' });
}

export function useAppRoute(): AppRoute {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined'
      ? parseLocation(window.location.pathname, window.location.search)
      : { kind: 'home' }
  );

  useEffect(() => {
    const sync = () => {
      setRoute(parseLocation(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', sync);
    window.addEventListener(ROUTE_EVENT, sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(ROUTE_EVENT, sync);
    };
  }, []);

  return route;
}
