import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  ExternalLink,
  FileText,
  FolderTree,
  Home,
  LayoutDashboard,
  Leaf,
  LogOut,
  Menu,
  Package,
  Search,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Store,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { canAccessSection, useAuth } from '../../context/AuthContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { formatCurrency } from '../../lib/format';
import { navigateTo } from '../../lib/router';
import type { NavSection } from '../../types';
import { ImageWithFallback } from '../ui/ImageWithFallback';

interface NavItem {
  id: NavSection;
  label: string;
  group: 'Overview' | 'Catalog & Stock' | 'People' | 'Transactions' | 'Insights';
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'Overview', icon: LayoutDashboard },
  { id: 'products', label: 'Products', group: 'Catalog & Stock', icon: Package },
  { id: 'categories', label: 'Categories', group: 'Catalog & Stock', icon: FolderTree },
  { id: 'inventory', label: 'Inventory', group: 'Catalog & Stock', icon: Boxes },
  { id: 'customers', label: 'Customers', group: 'People', icon: Users },
  { id: 'suppliers', label: 'Suppliers', group: 'People', icon: Truck },
  { id: 'purchases', label: 'Purchases', group: 'Transactions', icon: ShoppingBag },
  { id: 'orders', label: 'Online Orders', group: 'Transactions', icon: ClipboardList },
  { id: 'pos', label: 'Sales / POS', group: 'Transactions', icon: ShoppingCart },
  { id: 'invoices', label: 'Billing / Invoices', group: 'Transactions', icon: FileText },
  { id: 'reports', label: 'Reports', group: 'Insights', icon: BarChart3 },
  { id: 'settings', label: 'Settings', group: 'Insights', icon: Settings },
];

interface AppShellProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  children: React.ReactNode;
}

interface GlobalSearchResult {
  id: string;
  title: string;
  subtitle: string;
  target: NavSection;
  tag: string;
}

export function AppShell({ activeSection, onNavigate, children }: AppShellProps) {
  const { profile, logout } = useAuth();
  const { products, customers, sales, purchases, orders, settings } = useStoreData();
  const { confirm } = useToast();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const searchBoxRef = useRef<HTMLDivElement>(null);
  const bellBoxRef = useRef<HTMLDivElement>(null);
  const accountBoxRef = useRef<HTMLDivElement>(null);

  const role = profile?.role;
  const sym = settings.currencySymbol || '৳';
  const visibleItems = NAV_ITEMS.filter((item) => canAccessSection(item.id, role));
  const currentMeta = NAV_ITEMS.find((i) => i.id === activeSection);
  const brandTitle =
    !settings.shopName || settings.shopName === 'Freshly Smart Grocery'
      ? 'Freshly Smart Groceries'
      : settings.shopName;

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchBoxRef.current && !searchBoxRef.current.contains(target)) {
        setSearchFocused(false);
      }
      if (bellBoxRef.current && !bellBoxRef.current.contains(target)) {
        setNotificationsOpen(false);
      }
      if (accountBoxRef.current && !accountBoxRef.current.contains(target)) {
        setAccountMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchFocused(false);
        setNotificationsOpen(false);
        setAccountMenuOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  const lowStockAlerts = useMemo(
    () => products.filter((p) => p.stock <= p.minStock).slice(0, 5),
    [products]
  );
  const lowStockTotal = useMemo(
    () => products.filter((p) => p.stock <= p.minStock).length,
    [products]
  );
  const unpaidInvoices = useMemo(
    () => sales.filter((s) => s.paymentStatus !== 'Paid').slice(0, 4),
    [sales]
  );
  const unpaidTotal = useMemo(
    () => sales.filter((s) => s.paymentStatus !== 'Paid').length,
    [sales]
  );
  const pendingOnlineOrders = useMemo(
    () =>
      canAccessSection('orders', role)
        ? orders.filter((o) => o.status === 'Pending').slice(0, 4)
        : [],
    [orders, role]
  );
  const pendingOnlineCount = useMemo(
    () =>
      canAccessSection('orders', role)
        ? orders.filter((o) => o.status === 'Pending').length
        : 0,
    [orders, role]
  );
  const totalAlertCount = lowStockTotal + unpaidTotal + pendingOnlineCount;

  const searchResults = useMemo<GlobalSearchResult[]>(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    const results: GlobalSearchResult[] = [];

    for (const item of visibleItems) {
      if (item.label.toLowerCase().includes(q)) {
        results.push({
          id: `nav-${item.id}`,
          title: item.label,
          subtitle: `Go to ${item.label} module`,
          target: item.id,
          tag: 'Module',
        });
      }
    }

    const prodTarget: NavSection = canAccessSection('products', role) ? 'products' : 'pos';
    for (const p of products) {
      if (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      ) {
        results.push({
          id: `prod-${p.id}`,
          title: p.name,
          subtitle: `${p.barcode} · ${p.stock} ${p.unit} · ${formatCurrency(p.sellingPrice, sym)}`,
          target: prodTarget,
          tag: 'Product',
        });
        if (results.length >= 8) break;
      }
    }

    if (canAccessSection('customers', role)) {
      for (const c of customers) {
        if (c.fullName.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)) {
          results.push({
            id: `cust-${c.id}`,
            title: c.fullName,
            subtitle: c.phone,
            target: 'customers',
            tag: 'Customer',
          });
          if (results.length >= 10) break;
        }
      }
    }

    if (canAccessSection('invoices', role)) {
      for (const s of sales) {
        if (
          s.invoiceNumber.toLowerCase().includes(q) ||
          s.customerName.toLowerCase().includes(q)
        ) {
          results.push({
            id: `sale-${s.id}`,
            title: s.invoiceNumber,
            subtitle: `${s.customerName} · ${formatCurrency(s.totalAmount, sym)}`,
            target: 'invoices',
            tag: 'Invoice',
          });
          if (results.length >= 12) break;
        }
      }
    }

    if (canAccessSection('purchases', role)) {
      for (const po of purchases) {
        if (
          po.purchaseNumber.toLowerCase().includes(q) ||
          po.supplierName.toLowerCase().includes(q)
        ) {
          results.push({
            id: `po-${po.id}`,
            title: po.purchaseNumber,
            subtitle: `${po.supplierName} · ${formatCurrency(po.totalAmount, sym)}`,
            target: 'purchases',
            tag: 'Purchase',
          });
          if (results.length >= 12) break;
        }
      }
    }

    if (canAccessSection('orders', role)) {
      for (const ord of orders) {
        if (
          ord.orderNumber.toLowerCase().includes(q) ||
          ord.customerName.toLowerCase().includes(q) ||
          ord.customerPhone.toLowerCase().includes(q)
        ) {
          results.push({
            id: `ord-${ord.id}`,
            title: ord.orderNumber,
            subtitle: `${ord.customerName} · ${ord.status} · ${formatCurrency(ord.totalAmount, sym)}`,
            target: 'orders',
            tag: 'Online Order',
          });
          if (results.length >= 12) break;
        }
      }
    }

    return results.slice(0, 8);
  }, [globalQuery, visibleItems, products, customers, sales, purchases, orders, role, sym]);

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    const ok = await confirm({
      title: 'Sign Out',
      message: 'Are you sure you want to sign out of your staff session?',
      confirmLabel: 'Sign Out',
      variant: 'danger',
    });
    if (ok) {
      await logout();
    }
  };

  const roleLabel =
    role === 'admin'
      ? 'Administrator'
      : role === 'manager'
      ? 'Store Manager'
      : role === 'cashier'
      ? 'POS Cashier'
      : 'Staff';

  const initials = useMemo(() => {
    const raw = (profile?.displayName || profile?.email || 'S').trim();
    const parts = raw.split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return raw.slice(0, 2).toUpperCase();
  }, [profile]);

  const SidebarContent = ({ isMobile = false }: { isMobile?: boolean }) => (
    <div className="flex flex-col h-full bg-white border-r border-emerald-950/10 select-none">
      {/* Sidebar Top Controls */}
      <div className="px-3.5 pt-3.5 pb-2 flex items-center justify-between shrink-0">
        {(!collapsed || isMobile) && (
          <span className="text-[11px] font-semibold text-slate-400 tracking-wide px-1.5">
            Store Menu
          </span>
        )}
        {isMobile ? (
          <div className="flex items-center justify-between w-full">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#087A45] text-white flex items-center justify-center shrink-0">
                <Leaf className="w-4 h-4" />
              </div>
              <span className="font-display text-sm font-bold text-slate-900 truncate">
                {brandTitle}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              aria-label="Close navigation menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className={`p-1.5 rounded-lg text-slate-400 hover:text-[#087A45] hover:bg-[#E9F8EF] transition-colors ${
              collapsed ? 'mx-auto' : ''
            }`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5" aria-label="Main navigation">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          const showPendingBadge = item.id === 'orders' && pendingOnlineCount > 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                if (isMobile) setMobileOpen(false);
              }}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 whitespace-nowrap ${
                active
                  ? 'bg-[#E9F8EF] text-[#087A45] font-semibold shadow-[inset_0_0_0_1px_rgba(8,122,69,0.16)]'
                  : 'text-slate-600 hover:bg-[#F7FAF8] hover:text-[#087A45]'
              } ${collapsed && !isMobile ? 'justify-center px-2' : ''}`}
            >
              <Icon
                className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                  active ? 'text-[#087A45]' : 'text-slate-400'
                }`}
              />
              {(!collapsed || isMobile) && (
                <>
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {showPendingBadge && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold font-mono tabular-nums bg-amber-100 text-amber-800 border border-amber-200">
                      {pendingOnlineCount}
                    </span>
                  )}
                </>
              )}
              {collapsed && !isMobile && showPendingBadge && (
                <span className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-amber-500" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Grocery Promotional Banner */}
      {(!collapsed || isMobile) && (
        <div className="px-3 pb-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              onNavigate(canAccessSection('pos', role) ? 'pos' : 'dashboard');
              if (isMobile) setMobileOpen(false);
            }}
            className="group relative w-full h-36 rounded-2xl overflow-hidden border border-emerald-200/80 shadow-xs text-left block"
          >
            <img
              src="/src/assets/images/fresh_produce_pack_1795655564755.jpg"
              alt="Fresh daily groceries"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#054527]/95 via-[#087A45]/60 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-3.5 text-white">
              <p className="font-display text-sm font-bold leading-snug">
                Shop Smart, Live Better
              </p>
              <p className="text-[11px] text-emerald-100 mt-0.5 leading-tight">
                Fresh produce &amp; daily essentials ready for fast billing
              </p>
            </div>
          </button>
        </div>
      )}

      {/* Logout Action */}
      <div className="p-3 border-t border-slate-100 shrink-0">
        <button
          type="button"
          onClick={handleLogout}
          title={collapsed && !isMobile ? 'Logout' : undefined}
          className={`w-full flex items-center justify-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-white bg-red-600 hover:bg-red-700 shadow-xs transition-colors whitespace-nowrap ${
            collapsed && !isMobile ? 'px-2' : ''
          }`}
        >
          <LogOut className="w-[18px] h-[18px] shrink-0" />
          {(!collapsed || isMobile) && <span>Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7FAF8] flex flex-col">
      {/* Top Green Grocery Brand Header */}
      <header className="sticky top-0 z-30 h-16 bg-[#087A45] text-white shadow-[0_2px_14px_rgba(5,69,39,0.16)] border-b border-emerald-950/15 px-3 sm:px-6 flex items-center justify-between gap-3 no-print">
        {/* Left: Mobile Drawer Button + Logo + Brand + Tagline */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="lg:hidden p-2 -ml-1 rounded-xl text-white/90 hover:bg-white/15 transition-colors"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex items-center gap-2.5 min-w-0 text-left group"
          >
            <div className="w-10 h-10 rounded-xl bg-white/95 p-0.5 flex items-center justify-center shadow-xs shrink-0 overflow-hidden transition-transform duration-150 group-hover:scale-[1.03]">
              <ImageWithFallback
                src={settings.logoUrl}
                alt={brandTitle}
                className="w-full h-full rounded-[10px] object-cover"
                fallbackClassName="w-full h-full rounded-[10px] bg-[#E9F8EF] text-[#087A45] flex items-center justify-center"
              />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm sm:text-base font-bold text-white truncate leading-tight">
                {brandTitle}
              </p>
              <p className="text-[11px] text-emerald-100/95 truncate leading-tight mt-0.5">
                Freshness at Your Doorstep
              </p>
            </div>
          </button>
        </div>

        {/* Center System Title */}
        <div className="hidden xl:flex items-center gap-2 px-4 py-1.5 rounded-xl bg-white/10 border border-white/15 shrink-0">
          <Store className="w-4 h-4 text-emerald-100 shrink-0" />
          <span className="text-sm font-semibold text-white tracking-tight whitespace-nowrap">
            Smart Grocery Shop Management System
          </span>
        </div>

        {/* Right: Quick Search + Notification Bell + Cashier/User Profile & Account Controls */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Global Quick Search */}
          <div ref={searchBoxRef} className="relative hidden md:block w-52 lg:w-64">
            <Search className="w-3.5 h-3.5 text-emerald-100/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={globalQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setGlobalQuery(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="Quick search..."
              aria-label="Quick search across store records"
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-white/15 border border-white/20 rounded-xl text-white placeholder:text-emerald-100/80 focus:bg-white focus:text-slate-900 focus:placeholder:text-slate-400 focus:outline-none transition-all"
            />
            {globalQuery && (
              <button
                type="button"
                onClick={() => setGlobalQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-emerald-100 hover:text-white"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {searchFocused && globalQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-slate-200 rounded-2xl shadow-[0_12px_32px_rgba(15,23,42,0.12)] overflow-hidden z-50 text-slate-900 page-enter">
                {searchResults.length === 0 ? (
                  <div className="px-4 py-4 text-xs text-slate-500 text-center">
                    No matching modules, products, customers, or invoices.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                    {searchResults.map((res) => (
                      <button
                        key={res.id}
                        type="button"
                        onClick={() => {
                          onNavigate(res.target);
                          setSearchFocused(false);
                          setGlobalQuery('');
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-[#E9F8EF]/60 transition-colors flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {res.title}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {res.subtitle}
                          </p>
                        </div>
                        <span className="text-[11px] font-medium text-[#087A45] shrink-0">
                          {res.tag}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Notification Bell (Real Firestore Alerts) */}
          <div ref={bellBoxRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setNotificationsOpen((v) => !v);
                setAccountMenuOpen(false);
              }}
              className={`relative w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                notificationsOpen
                  ? 'bg-white text-[#087A45] shadow-xs'
                  : 'bg-white/10 text-white/95 hover:bg-white/20 border border-white/15'
              }`}
              aria-label={`Notifications (${totalAlertCount} active alerts)`}
              aria-expanded={notificationsOpen}
              title="Store Alerts"
            >
              <Bell className="w-[18px] h-[18px]" />
              {totalAlertCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold font-mono tabular-nums flex items-center justify-center ring-2 ring-[#087A45]">
                  {totalAlertCount > 99 ? '99+' : totalAlertCount}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="absolute right-0 top-full mt-2.5 w-80 max-w-[90vw] bg-white text-slate-900 border border-slate-200/90 rounded-2xl shadow-[0_14px_36px_rgba(15,23,42,0.14)] overflow-hidden z-50 page-enter">
                <div className="px-4 py-3 border-b border-slate-100 bg-[#F7FAF8] flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-slate-900">Store Alerts</span>
                    <p className="text-[10.5px] text-slate-500 mt-0.5">
                      Low stock &amp; pending invoice notices
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-[#087A45] bg-[#E9F8EF] px-2 py-0.5 rounded-md font-mono tabular-nums">
                    {totalAlertCount} active
                  </span>
                </div>

                {totalAlertCount === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    All products are well stocked and all invoices are paid.
                  </div>
                ) : (
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {pendingOnlineOrders.map((ord) => (
                      <button
                        key={`ord-${ord.id}`}
                        type="button"
                        onClick={() => {
                          setNotificationsOpen(false);
                          onNavigate('orders');
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-emerald-50/50 flex items-start gap-2.5 transition-colors"
                      >
                        <div className="w-7 h-7 rounded-lg bg-[#E9F8EF] text-[#087A45] flex items-center justify-center shrink-0 mt-0.5">
                          <ClipboardList className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {ord.orderNumber} · {ord.customerName}
                          </p>
                          <p className="text-[11px] text-[#087A45] font-mono tabular-nums mt-0.5">
                            Pending Online Order · {formatCurrency(ord.totalAmount, sym)}
                          </p>
                        </div>
                      </button>
                    ))}

                    {lowStockAlerts.map((p) => (
                      <button
                        key={`low-${p.id}`}
                        type="button"
                        onClick={() => {
                          setNotificationsOpen(false);
                          onNavigate(canAccessSection('inventory', role) ? 'inventory' : 'pos');
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-amber-50/50 flex items-start gap-2.5 transition-colors"
                      >
                        <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-900 truncate">{p.name}</p>
                          <p className="text-[11px] text-amber-700 font-mono tabular-nums mt-0.5">
                            {p.stock === 0 ? 'Out of stock' : `Low stock: ${p.stock} ${p.unit}`} (Min{' '}
                            {p.minStock})
                          </p>
                        </div>
                      </button>
                    ))}

                    {unpaidInvoices.map((inv) => (
                      <button
                        key={`inv-${inv.id}`}
                        type="button"
                        onClick={() => {
                          setNotificationsOpen(false);
                          onNavigate(canAccessSection('invoices', role) ? 'invoices' : 'dashboard');
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5 transition-colors"
                      >
                        <div className="w-7 h-7 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0 mt-0.5">
                          <CreditCard className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {inv.invoiceNumber} · {inv.customerName}
                          </p>
                          <p className="text-[11px] text-red-600 font-mono tabular-nums mt-0.5">
                            Due: {formatCurrency(inv.dueAmount, sym)} ({inv.paymentStatus})
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* View Public Storefront */}
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-white/10 hover:bg-white/20 border border-white/15 rounded-xl transition-colors whitespace-nowrap shrink-0"
            title="Open Customer Storefront"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Storefront</span>
          </button>

          {/* Quick POS Action when outside POS */}
          {canAccessSection('pos', role) && activeSection !== 'pos' && (
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#087A45] bg-white hover:bg-[#E9F8EF] rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Open POS</span>
            </button>
          )}

          {/* Cashier / Staff Profile & Account Controls */}
          <div ref={accountBoxRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setAccountMenuOpen((v) => !v);
                setNotificationsOpen(false);
              }}
              className={`flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-xl border transition-all text-left ${
                accountMenuOpen
                  ? 'bg-white/20 border-white/30'
                  : 'bg-white/10 border-white/15 hover:bg-white/20'
              }`}
              aria-label="Account menu"
              aria-expanded={accountMenuOpen}
            >
              <div
                className="w-7 h-7 rounded-full bg-white text-[#087A45] text-[11px] font-bold flex items-center justify-center shrink-0 shadow-xs"
                aria-hidden="true"
              >
                {initials}
              </div>
              <div className="hidden sm:block min-w-0 leading-tight">
                <p className="text-xs font-semibold text-white truncate max-w-[120px]">
                  {profile?.displayName}
                </p>
                <p className="text-[10.5px] text-emerald-100/90 truncate">{roleLabel}</p>
              </div>
              <ChevronDown
                className={`w-3.5 h-3.5 text-emerald-100 hidden sm:block shrink-0 transition-transform duration-150 ${
                  accountMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {accountMenuOpen && (
              <div className="absolute right-0 top-full mt-2.5 w-64 bg-white text-slate-900 border border-slate-200/90 rounded-2xl shadow-[0_14px_36px_rgba(15,23,42,0.14)] overflow-hidden z-50 page-enter">
                <div className="px-4 py-3.5 border-b border-slate-100 bg-[#F7FAF8] flex items-center gap-3">
                  <div
                    className="w-9 h-9 rounded-full bg-[#087A45] text-white text-xs font-bold flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {profile?.displayName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{profile?.email}</p>
                    <p className="text-[11px] font-semibold text-[#087A45] mt-0.5">{roleLabel}</p>
                  </div>
                </div>
                <div className="p-1.5 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onNavigate('dashboard');
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-[#E9F8EF] hover:text-[#087A45] rounded-xl flex items-center gap-2.5 transition-colors"
                  >
                    <LayoutDashboard className="w-3.5 h-3.5" />
                    Dashboard Overview
                  </button>
                  {canAccessSection('invoices', role) && (
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onNavigate('invoices');
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-[#E9F8EF] hover:text-[#087A45] rounded-xl flex items-center gap-2.5 transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Billing / Invoices
                    </button>
                  )}
                  {canAccessSection('settings', role) && (
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onNavigate('settings');
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-[#E9F8EF] hover:text-[#087A45] rounded-xl flex items-center gap-2.5 transition-colors"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      Store Settings
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      navigateTo('/');
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-[#E9F8EF] hover:text-[#087A45] rounded-xl flex items-center gap-2.5 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Customer Storefront
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50 rounded-xl flex items-center gap-2.5 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Body Layout: Sidebar + Workspace */}
      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar */}
        <aside
          className={`hidden lg:block shrink-0 transition-[width] duration-200 no-print ${
            collapsed ? 'w-[76px]' : 'w-64'
          }`}
        >
          <div className="sticky top-16 h-[calc(100vh-4rem)]">
            <SidebarContent />
          </div>
        </aside>

        {/* Mobile Slide-out Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
              onClick={() => setMobileOpen(false)}
            />
            <div className="relative z-10 w-68 max-w-[82vw] h-full shadow-2xl">
              <SidebarContent isMobile />
            </div>
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {/* Page Breadcrumb & Title Strip */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4 no-print">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <Home className="w-3.5 h-3.5 text-[#087A45] shrink-0" />
                <span className="truncate max-w-[170px]">{brandTitle}</span>
                <span aria-hidden="true">/</span>
                <span className="font-medium text-slate-700">{currentMeta?.group || 'Workspace'}</span>
              </div>
              <div className="mt-1 inline-block">
                <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  {currentMeta?.label || 'Dashboard'}
                </h1>
                <div className="mt-1 h-0.5 w-10 rounded-full bg-[#087A45]" />
              </div>
            </div>

            {activeSection === 'pos' && (
              <div className="hidden md:flex items-center gap-4 pl-5 pr-2 py-1.5 rounded-2xl bg-gradient-to-r from-[#E9F8EF] via-[#F2FBF6] to-white border border-emerald-200/70 shadow-2xs overflow-hidden">
                <div>
                  <p className="font-display text-sm font-bold text-[#087A45] leading-tight">
                    Fresh Products, Better Life
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Fast counter billing &amp; real-time stock sync
                  </p>
                </div>
                <img
                  src="/src/assets/images/fresh_produce_pack_1795655564755.jpg"
                  alt="Fresh organic produce"
                  referrerPolicy="no-referrer"
                  className="w-28 h-12 rounded-xl object-cover border border-emerald-100 shrink-0"
                />
              </div>
            )}
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}
