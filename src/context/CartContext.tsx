import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../lib/firebase';
import { getDiscountedPrice } from '../lib/format';
import { saveCustomerCartDoc } from '../services/firestoreService';
import type { CustomerCart, Product, StoreCartEntry } from '../types';
import { useAuth } from './AuthContext';
import { useStoreData } from './StoreDataContext';
import { useToast } from './ToastContext';

const LOCAL_CART_KEY = 'fsg_guest_cart_v1';
const LOCAL_WISHLIST_KEY = 'fsg_guest_wishlist_v1';

export interface HydratedCartLine {
  product: Product;
  quantity: number;
  unitPrice: number;
  discountedUnitPrice: number;
  lineSubtotal: number;
  lineDiscount: number;
  lineTotal: number;
}

interface CartContextValue {
  entries: StoreCartEntry[];
  lines: HydratedCartLine[];
  wishlistIds: string[];
  totalItemCount: number;
  subtotal: number;
  discountTotal: number;
  netMerchandise: number;
  taxAmount: number;
  deliveryFee: number;
  amountUntilFreeDelivery: number;
  finalTotal: number;
  addToCart: (product: Product, qty?: number) => void;
  updateQuantity: (productId: string, qty: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => Promise<void>;
  toggleWishlist: (product: Product) => void;
  isInWishlist: (productId: string) => boolean;
}

const CartContext = createContext<CartContextValue | null>(null);

function readLocalEntries(): StoreCartEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is StoreCartEntry =>
        typeof x?.productId === 'string' && typeof x?.quantity === 'number' && x.quantity > 0
    );
  } catch {
    return [];
  }
}

function readLocalWishlist(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_WISHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady } = useAuth();
  const { products, settings } = useStoreData();
  const { notify } = useToast();

  const [entries, setEntries] = useState<StoreCartEntry[]>(() => readLocalEntries());
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => readLocalWishlist());
  const hydratedRemoteForUidRef = useRef<string | null>(null);

  const persist = useCallback(
    (nextEntries: StoreCartEntry[], nextWishlist: string[]) => {
      try {
        localStorage.setItem(LOCAL_CART_KEY, JSON.stringify(nextEntries));
        localStorage.setItem(LOCAL_WISHLIST_KEY, JSON.stringify(nextWishlist));
      } catch {
        // Ignore storage quota errors
      }
      if (isFirebaseConfigured && user && user.emailVerified) {
        void saveCustomerCartDoc(user.uid, nextEntries, nextWishlist).catch((err) => {
          console.warn('Could not sync cart to Firestore:', err);
        });
      }
    },
    [user]
  );

  // Sync with customerCarts/{uid} when signed in & verified
  useEffect(() => {
    if (!isFirebaseConfigured || !authReady) return;
    if (!user || !user.emailVerified) {
      hydratedRemoteForUidRef.current = null;
      return;
    }

    const cartRef = doc(db, 'customerCarts', user.uid);
    const unsub = onSnapshot(
      cartRef,
      (snap) => {
        const remote = snap.exists() ? (snap.data() as CustomerCart) : null;
        const remoteItems = Array.isArray(remote?.items) ? remote.items : [];
        const remoteWishlist = Array.isArray(remote?.wishlistIds) ? remote.wishlistIds : [];

        if (hydratedRemoteForUidRef.current !== user.uid) {
          hydratedRemoteForUidRef.current = user.uid;
          const localItems = readLocalEntries();
          const localWish = readLocalWishlist();

          // Merge guest items into remote cart on initial sign-in hydration
          const mergedMap = new Map<string, number>();
          for (const it of remoteItems) mergedMap.set(it.productId, it.quantity);
          for (const it of localItems) {
            mergedMap.set(it.productId, Math.max(mergedMap.get(it.productId) || 0, it.quantity));
          }
          const mergedItems = Array.from(mergedMap.entries())
            .map(([productId, quantity]) => ({ productId, quantity }))
            .slice(0, 50);
          const mergedWish = Array.from(new Set([...remoteWishlist, ...localWish])).slice(0, 100);

          setEntries(mergedItems);
          setWishlistIds(mergedWish);

          if (localItems.length > 0 || localWish.length > 0) {
            void saveCustomerCartDoc(user.uid, mergedItems, mergedWish).catch(() => {});
          }
        } else {
          setEntries(remoteItems);
          setWishlistIds(remoteWishlist);
        }
      },
      (err) => {
        console.warn('Cart sync listener error:', err);
      }
    );

    return () => {
      unsub();
    };
  }, [user, authReady]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const lines = useMemo<HydratedCartLine[]>(() => {
    const result: HydratedCartLine[] = [];
    for (const entry of entries) {
      const product = productMap.get(entry.productId);
      if (!product) continue;
      const qty = Math.min(
        Math.max(0.01, entry.quantity),
        product.stock > 0 ? product.stock : entry.quantity
      );
      const unitPrice = Number(product.sellingPrice || 0);
      const discountedUnitPrice = getDiscountedPrice(unitPrice, product.discountPercent || 0);
      const lineSubtotal = Number((unitPrice * qty).toFixed(2));
      const lineTotal = Number((discountedUnitPrice * qty).toFixed(2));
      const lineDiscount = Math.max(0, Number((lineSubtotal - lineTotal).toFixed(2)));
      result.push({
        product,
        quantity: qty,
        unitPrice,
        discountedUnitPrice,
        lineSubtotal,
        lineDiscount,
        lineTotal,
      });
    }
    return result;
  }, [entries, productMap]);

  const totals = useMemo(() => {
    const subtotal = Number(lines.reduce((s, l) => s + l.lineSubtotal, 0).toFixed(2));
    const discountTotal = Number(lines.reduce((s, l) => s + l.lineDiscount, 0).toFixed(2));
    const netMerchandise = Math.max(0, Number((subtotal - discountTotal).toFixed(2)));
    const taxRate = Math.min(100, Math.max(0, Number(settings.taxRate || 0)));
    const taxAmount = Number(((netMerchandise * taxRate) / 100).toFixed(2));
    const baseDeliveryFee = Math.max(0, Number(settings.deliveryFee ?? 60));
    const freeThreshold = Math.max(0, Number(settings.freeDeliveryThreshold ?? 1500));
    const deliveryFee =
      lines.length === 0
        ? 0
        : freeThreshold > 0 && netMerchandise >= freeThreshold
        ? 0
        : Number(baseDeliveryFee.toFixed(2));
    const amountUntilFreeDelivery =
      freeThreshold > 0 && netMerchandise < freeThreshold
        ? Number((freeThreshold - netMerchandise).toFixed(2))
        : 0;
    const finalTotal = Number((netMerchandise + taxAmount + deliveryFee).toFixed(2));
    const totalItemCount = lines.reduce(
      (sum, l) => sum + (l.quantity >= 1 ? Math.round(l.quantity) : 1),
      0
    );

    return {
      totalItemCount,
      subtotal,
      discountTotal,
      netMerchandise,
      taxAmount,
      deliveryFee,
      amountUntilFreeDelivery,
      finalTotal,
    };
  }, [lines, settings]);

  const addToCart = useCallback(
    (product: Product, qty = 1) => {
      if (product.stock <= 0) {
        notify('warning', 'Out of stock', `${product.name} is currently unavailable.`);
        return;
      }
      const step = Math.max(1, qty);
      const existing = entries.find((e) => e.productId === product.id);
      let nextEntries: StoreCartEntry[];

      if (existing) {
        const desired = Number((existing.quantity + step).toFixed(4));
        if (desired > product.stock) {
          notify(
            'warning',
            'Stock limit reached',
            `Only ${product.stock} ${product.unit} available in stock.`
          );
          return;
        }
        nextEntries = entries.map((e) =>
          e.productId === product.id ? { ...e, quantity: desired } : e
        );
      } else {
        const initialQty = Math.min(step, product.stock);
        nextEntries = [...entries, { productId: product.id, quantity: initialQty }];
      }

      setEntries(nextEntries);
      persist(nextEntries, wishlistIds);
      notify('success', 'Added to cart', `${product.name} added to your grocery bag.`);
    },
    [entries, notify, persist, wishlistIds]
  );

  const updateQuantity = useCallback(
    (productId: string, qty: number) => {
      const prod = productMap.get(productId);
      if (qty <= 0) {
        const next = entries.filter((e) => e.productId !== productId);
        setEntries(next);
        persist(next, wishlistIds);
        return;
      }
      let safeQty = qty;
      if (prod && safeQty > prod.stock) {
        notify('warning', 'Stock limit', `Only ${prod.stock} ${prod.unit} in stock.`);
        safeQty = prod.stock;
      }
      const next = entries.map((e) =>
        e.productId === productId ? { ...e, quantity: Number(safeQty.toFixed(4)) } : e
      );
      setEntries(next);
      persist(next, wishlistIds);
    },
    [entries, notify, persist, productMap, wishlistIds]
  );

  const removeFromCart = useCallback(
    (productId: string) => {
      const next = entries.filter((e) => e.productId !== productId);
      setEntries(next);
      persist(next, wishlistIds);
    },
    [entries, persist, wishlistIds]
  );

  const clearCart = useCallback(async () => {
    setEntries([]);
    try {
      localStorage.setItem(LOCAL_CART_KEY, JSON.stringify([]));
    } catch {
      // Ignore
    }
    if (isFirebaseConfigured && user && user.emailVerified) {
      await saveCustomerCartDoc(user.uid, [], wishlistIds);
    }
  }, [user, wishlistIds]);

  const toggleWishlist = useCallback(
    (product: Product) => {
      const exists = wishlistIds.includes(product.id);
      const next = exists
        ? wishlistIds.filter((id) => id !== product.id)
        : [...wishlistIds, product.id];
      setWishlistIds(next);
      persist(entries, next);
      notify('info', exists ? 'Removed from saved items' : 'Saved to wishlist', product.name);
    },
    [entries, notify, persist, wishlistIds]
  );

  const isInWishlist = useCallback(
    (productId: string) => wishlistIds.includes(productId),
    [wishlistIds]
  );

  return (
    <CartContext.Provider
      value={{
        entries,
        lines,
        wishlistIds,
        ...totals,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        toggleWishlist,
        isInWishlist,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within CartProvider');
  }
  return ctx;
}
