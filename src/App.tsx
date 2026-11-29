import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AuthProvider, canAccessSection, getDefaultSectionForRole, useAuth } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { StoreDataProvider, useStoreData } from './context/StoreDataContext';
import { ToastProvider, useToast } from './context/ToastContext';
import { navigateTo, useAppRoute } from './lib/router';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { DashboardView } from './components/modules/DashboardView';
import { OrdersView } from './components/modules/OrdersView';
import { ProductsView } from './components/modules/ProductsView';
import { CategoriesView } from './components/modules/CategoriesView';
import { InventoryView } from './components/modules/InventoryView';
import { CustomersView } from './components/modules/CustomersView';
import { SuppliersView } from './components/modules/SuppliersView';
import { PurchasesView } from './components/modules/PurchasesView';
import { PosView } from './components/modules/PosView';
import { InvoicesView } from './components/modules/InvoicesView';
import { ReportsView } from './components/modules/ReportsView';
import { SettingsView } from './components/modules/SettingsView';
import { HomePage } from './components/storefront/HomePage';
import { ShopPage } from './components/storefront/ShopPage';
import { ProductDetailPage } from './components/storefront/ProductDetailPage';
import { CartPage } from './components/storefront/CartPage';
import { CheckoutPage } from './components/storefront/CheckoutPage';
import { CustomerAuthPages } from './components/storefront/CustomerAuthPages';
import { CustomerAccountPage } from './components/storefront/CustomerAccountPage';
import type { CartItem, NavSection, Product } from './types';

function AdminWorkspace({ initialSection }: { initialSection?: NavSection }) {
  const { user, profile } = useAuth();
  const { products, dataError } = useStoreData();
  const { notify } = useToast();
  const [activeSection, setActiveSection] = useState<NavSection>(initialSection || 'dashboard');
  const [quickCreateIntent, setQuickCreateIntent] = useState<{
    section: NavSection;
    nonce: number;
  } | null>(null);
  const quickNonceRef = useRef<number>(0);
  const [posCart, setPosCart] = useState<CartItem[]>([]);

  const scanBufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);
  const keyIntervalsRef = useRef<number[]>([]);

  useEffect(() => {
    if (initialSection) {
      setActiveSection(initialSection);
    } else {
      setActiveSection('dashboard');
    }
  }, [initialSection]);

  const handleNavigate = useCallback(
    (section: NavSection, options?: { openCreate?: boolean }) => {
      setActiveSection(section);
      navigateTo(section === 'dashboard' ? '/admin' : `/admin/${section}`);
      if (options?.openCreate) {
        quickNonceRef.current += 1;
        setQuickCreateIntent({ section, nonce: quickNonceRef.current });
      } else {
        setQuickCreateIntent(null);
      }
    },
    []
  );

  useEffect(() => {
    if (!user) {
      setPosCart([]);
    }
  }, [user]);

  useEffect(() => {
    if (profile && !canAccessSection(activeSection, profile.role)) {
      const fallback = getDefaultSectionForRole(profile.role);
      setActiveSection(fallback);
      navigateTo(fallback === 'dashboard' ? '/admin' : `/admin/${fallback}`, { replace: true });
    }
  }, [profile, activeSection]);

  const addProductToCart = useCallback(
    (product: Product) => {
      if (product.stock <= 0) {
        notify('warning', 'Out of stock', `${product.name} has 0 stock remaining.`);
        return;
      }

      setPosCart((prev) => {
        const existing = prev.find((c) => c.product.id === product.id);
        if (existing) {
          if (existing.quantity + 1 > product.stock) {
            notify(
              'warning',
              'Stock limit reached',
              `Only ${product.stock} ${product.unit} available.`
            );
            return prev;
          }
          return prev.map((c) =>
            c.product.id === product.id
              ? { ...c, quantity: Number((c.quantity + 1).toFixed(4)) }
              : c
          );
        }
        return [...prev, { product, quantity: 1 }];
      });
    },
    [notify]
  );

  // Global keyboard event listener for hardware/HID barcode scanners (active only in Admin/POS)
  useEffect(() => {
    if (!user || !user.emailVerified || !profile?.isActive || !canAccessSection('pos', profile.role)) {
      return;
    }

    const resetBuffer = () => {
      scanBufferRef.current = '';
      lastKeyTimeRef.current = 0;
      keyIntervalsRef.current = [];
    };

    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      // Do not intercept while a modal dialog is open
      if (document.querySelector('[role="dialog"]')) {
        return;
      }

      const now = Date.now();

      if (event.key === 'Enter') {
        const scannedCode = scanBufferRef.current.trim();
        const intervals = keyIntervalsRef.current;
        const avgInterval =
          intervals.length > 0
            ? intervals.reduce((sum, v) => sum + v, 0) / intervals.length
            : Infinity;
        resetBuffer();

        if (scannedCode.length < 2) return;

        const match = products.find(
          (p) => p.barcode.toLowerCase() === scannedCode.toLowerCase()
        );

        if (match) {
          event.preventDefault();
          addProductToCart(match);
          notify('success', 'Barcode scanned', `Added "${match.name}" to POS cart.`);
          if (activeSection !== 'pos') {
            setActiveSection('pos');
            navigateTo('/admin/pos');
          }
        } else if (activeSection === 'pos' || (scannedCode.length >= 4 && avgInterval < 85)) {
          event.preventDefault();
          notify('error', 'Barcode not found', `No product matches barcode "${scannedCode}".`);
        }
        return;
      }

      if (event.key === 'Escape') {
        resetBuffer();
        return;
      }

      if (event.key.length === 1) {
        if (lastKeyTimeRef.current > 0) {
          const delta = now - lastKeyTimeRef.current;
          if (delta > 1000) {
            scanBufferRef.current = '';
            keyIntervalsRef.current = [];
          } else {
            keyIntervalsRef.current.push(delta);
          }
        }
        lastKeyTimeRef.current = now;
        scanBufferRef.current += event.key;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, [user, profile, products, activeSection, addProductToCart, notify]);

  const renderSection = () => {
    switch (activeSection) {
      case 'dashboard':
        return <DashboardView onNavigate={handleNavigate} />;
      case 'orders':
        return <OrdersView />;
      case 'products':
        return (
          <ProductsView
            quickAddTrigger={
              quickCreateIntent?.section === 'products' ? quickCreateIntent.nonce : 0
            }
          />
        );
      case 'categories':
        return <CategoriesView />;
      case 'inventory':
        return <InventoryView />;
      case 'customers':
        return (
          <CustomersView
            quickAddTrigger={
              quickCreateIntent?.section === 'customers' ? quickCreateIntent.nonce : 0
            }
          />
        );
      case 'suppliers':
        return (
          <SuppliersView
            quickAddTrigger={
              quickCreateIntent?.section === 'suppliers' ? quickCreateIntent.nonce : 0
            }
          />
        );
      case 'purchases':
        return (
          <PurchasesView
            quickAddTrigger={
              quickCreateIntent?.section === 'purchases' ? quickCreateIntent.nonce : 0
            }
          />
        );
      case 'pos':
        return <PosView cart={posCart} setCart={setPosCart} onAddToCart={addProductToCart} />;
      case 'invoices':
        return <InvoicesView />;
      case 'reports':
        return <ReportsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView onNavigate={handleNavigate} />;
    }
  };

  return (
    <ProtectedRoute>
      <AppShell activeSection={activeSection} onNavigate={handleNavigate}>
        {dataError && (
          <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
            Database notice: {dataError}
          </div>
        )}
        <ProtectedRoute section={activeSection}>
          <div key={activeSection} className="page-enter">
            {renderSection()}
          </div>
        </ProtectedRoute>
      </AppShell>
    </ProtectedRoute>
  );
}

function AppRouter() {
  const route = useAppRoute();

  switch (route.kind) {
    case 'home':
      return <HomePage />;
    case 'shop':
      return <ShopPage searchQueryString={route.search} />;
    case 'product':
      return <ProductDetailPage productId={route.productId} />;
    case 'cart':
      return <CartPage />;
    case 'checkout':
      return <CheckoutPage />;
    case 'login':
      return <CustomerAuthPages mode="login" />;
    case 'signup':
      return <CustomerAuthPages mode="signup" />;
    case 'forgot-password':
      return <CustomerAuthPages mode="forgot-password" />;
    case 'account':
      return <CustomerAccountPage initialTab={route.tab} />;
    case 'admin':
      return <AdminWorkspace initialSection={route.section} />;
    default:
      return <HomePage />;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <StoreDataProvider>
            <CartProvider>
              <AppRouter />
            </CartProvider>
          </StoreDataProvider>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
