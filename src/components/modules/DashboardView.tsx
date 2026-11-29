import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Boxes,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  Eye,
  FolderTree,
  Package,
  Plus,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Truck,
  UserPlus,
  Users,
} from 'lucide-react';
import { canAccessSection, useAuth } from '../../context/AuthContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import {
  formatCurrency,
  formatDateOnly,
  formatDateTime,
  getDateInTimezone,
  getMonthKey,
  toJsDate,
} from '../../lib/format';
import type { NavSection, Sale } from '../../types';
import { SimpleBarChart } from '../ui/Charts';
import { ImageWithFallback } from '../ui/ImageWithFallback';
import { InvoicePreviewModal } from './InvoicePreviewModal';

interface DashboardViewProps {
  onNavigate: (section: NavSection, options?: { openCreate?: boolean }) => void;
}

function calcTrendPct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const { profile } = useAuth();
  const {
    loading,
    categories,
    products,
    customers,
    suppliers,
    purchases,
    sales,
    saleItems,
    orders,
    settings,
    seedStarterCatalog,
  } = useStoreData();
  const { notify } = useToast();
  const [seeding, setSeeding] = useState(false);
  const [previewSale, setPreviewSale] = useState<Sale | null>(null);

  const sym = settings.currencySymbol || '৳';
  const tz = settings.timezone || 'Asia/Dhaka';
  const role = profile?.role;
  const isManagerOrAdmin = role === 'admin' || role === 'manager';

  const metrics = useMemo(() => {
    const todayStr = getDateInTimezone(new Date(), tz);
    const [baseYear, baseMonth, baseDay] = todayStr.split('-').map(Number);
    const yesterdayStr = getDateInTimezone(
      new Date(Date.UTC(baseYear, baseMonth - 1, baseDay - 1, 12, 0, 0)),
      'UTC'
    );
    const thisMonth = getMonthKey(todayStr);
    const lastMonth = getMonthKey(
      getDateInTimezone(new Date(Date.UTC(baseYear, baseMonth - 2, 1, 12, 0, 0)), 'UTC')
    );

    let todaySalesTotal = 0;
    let todayInvoicesCount = 0;
    let yesterdaySalesTotal = 0;
    let monthlySalesTotal = 0;
    let monthlyInvoicesCount = 0;
    let lastMonthSalesTotal = 0;
    let totalRevenue = 0;
    let totalCollected = 0;
    let paidInvoicesCount = 0;

    for (const s of sales) {
      const total = s.totalAmount || 0;
      totalRevenue += total;
      totalCollected += s.paidAmount || 0;
      if (s.paymentStatus === 'Paid') paidInvoicesCount += 1;

      const sDate = s.saleDate || getDateInTimezone(toJsDate(s.createdAt), tz);
      const mk = getMonthKey(sDate);
      if (sDate === todayStr) {
        todaySalesTotal += total;
        todayInvoicesCount += 1;
      } else if (sDate === yesterdayStr) {
        yesterdaySalesTotal += total;
      }

      if (mk === thisMonth) {
        monthlySalesTotal += total;
        monthlyInvoicesCount += 1;
      } else if (mk === lastMonth) {
        lastMonthSalesTotal += total;
      }
    }

    const lowStockProducts = products.filter((p) => p.stock <= p.minStock);
    const outOfStockCount = lowStockProducts.filter((p) => p.stock <= 0).length;
    const totalStockUnits = Number(
      products.reduce((sum, p) => sum + (p.stock || 0), 0).toFixed(2)
    );

    // Last 14 days daily sales chart
    const dailyMap = new Map<string, number>();
    const dayLabels: { key: string; label: string }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.UTC(baseYear, baseMonth - 1, baseDay - i, 12, 0, 0));
      const key = getDateInTimezone(d, 'UTC');
      dailyMap.set(key, 0);
      dayLabels.push({ key, label: key.slice(5) });
    }
    for (const s of sales) {
      const sDate = s.saleDate || getDateInTimezone(toJsDate(s.createdAt), tz);
      if (dailyMap.has(sDate)) {
        dailyMap.set(sDate, (dailyMap.get(sDate) || 0) + (s.totalAmount || 0));
      }
    }
    const dailyChart = dayLabels.map((d) => ({
      label: d.label,
      value: dailyMap.get(d.key) || 0,
    }));
    const fourteenDayTotal = dailyChart.reduce((sum, d) => sum + d.value, 0);

    // Last 6 months monthly sales chart
    const monthLabels: { key: string; label: string }[] = [];
    const monthMap = new Map<string, number>();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(baseYear, baseMonth - 1 - i, 1, 12, 0, 0));
      const key = getMonthKey(getDateInTimezone(d, 'UTC'));
      const label = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(d);
      monthMap.set(key, 0);
      monthLabels.push({ key, label });
    }
    for (const s of sales) {
      const sDate = s.saleDate || getDateInTimezone(toJsDate(s.createdAt), tz);
      const mk = getMonthKey(sDate);
      if (monthMap.has(mk)) {
        monthMap.set(mk, (monthMap.get(mk) || 0) + (s.totalAmount || 0));
      }
    }
    const monthlyChart = monthLabels.map((m) => ({
      label: m.label,
      value: monthMap.get(m.key) || 0,
    }));
    const sixMonthTotal = monthlyChart.reduce((sum, m) => sum + m.value, 0);

    // Top-selling products
    const productLookup = new Map(products.map((p) => [p.id, p]));
    const productSalesAgg = new Map<
      string,
      { productId: string; name: string; imageUrl: string; unit: string; qty: number; revenue: number }
    >();
    let totalUnitsSold = 0;
    for (const item of saleItems) {
      totalUnitsSold += item.quantity || 0;
      const prod = productLookup.get(item.productId);
      const cur = productSalesAgg.get(item.productId) || {
        productId: item.productId,
        name: item.productName,
        imageUrl: prod?.imageUrl || '',
        unit: prod?.unit || 'pcs',
        qty: 0,
        revenue: 0,
      };
      cur.qty += item.quantity || 0;
      cur.revenue += item.lineTotal || 0;
      productSalesAgg.set(item.productId, cur);
    }
    const topProducts = Array.from(productSalesAgg.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const avgOrderValue = sales.length > 0 ? totalRevenue / sales.length : 0;
    const collectionRatePct = totalRevenue > 0 ? (totalCollected / totalRevenue) * 100 : 0;
    const pendingOrdersCount = orders.filter((o) => o.status === 'Pending').length;

    return {
      todaySalesTotal,
      todayInvoicesCount,
      todayTrendPct: calcTrendPct(todaySalesTotal, yesterdaySalesTotal),
      monthlySalesTotal,
      monthlyInvoicesCount,
      monthlyTrendPct: calcTrendPct(monthlySalesTotal, lastMonthSalesTotal),
      totalRevenue,
      totalCollected,
      collectionRatePct,
      paidInvoicesCount,
      avgOrderValue,
      totalUnitsSold: Number(totalUnitsSold.toFixed(2)),
      lowStockProducts,
      outOfStockCount,
      totalStockUnits,
      dailyChart,
      fourteenDayTotal,
      monthlyChart,
      sixMonthTotal,
      topProducts,
      pendingOrdersCount,
    };
  }, [sales, saleItems, products, orders, tz]);

  const previewSaleItems = useMemo(() => {
    if (!previewSale) return [];
    return saleItems.filter((item) => item.saleId === previewSale.id);
  }, [previewSale, saleItems]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await seedStarterCatalog();
      notify(
        'success',
        'Starter catalog created',
        'Sample categories, products, customers, and suppliers were added to Firestore.'
      );
    } catch (err) {
      notify('error', 'Failed to initialize catalog', extractErrorMessage(err));
    } finally {
      setSeeding(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-32 bg-white border border-slate-200/80 rounded-2xl p-5 flex flex-col justify-between animate-pulse"
            >
              <div className="flex items-center justify-between">
                <div className="h-3.5 w-24 rounded bg-slate-100" />
                <div className="w-10 h-10 rounded-xl bg-slate-100" />
              </div>
              <div className="h-7 w-28 rounded bg-slate-100" />
              <div className="h-3 w-32 rounded bg-slate-100" />
            </div>
          ))}
        </div>
        <div className="h-24 bg-white border border-slate-200/80 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-80 bg-white border border-slate-200/80 rounded-2xl animate-pulse" />
          <div className="h-80 bg-white border border-slate-200/80 rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  interface StatCardDef {
    label: string;
    value: string;
    subtext: string;
    trendPct?: number | null;
    trendLabel?: string;
    icon: React.ComponentType<{ className?: string }>;
    iconTone: string;
    action: () => void;
  }

  const statCards: StatCardDef[] = [
    {
      label: 'Total Products',
      value: products.length.toLocaleString(),
      subtext: `${metrics.totalStockUnits.toLocaleString()} units in stock`,
      icon: Package,
      iconTone: 'bg-emerald-50 text-[#059669]',
      action: () => onNavigate(canAccessSection('products', role) ? 'products' : 'pos'),
    },
    {
      label: 'Total Categories',
      value: categories.length.toLocaleString(),
      subtext: 'Organized shelf groups',
      icon: FolderTree,
      iconTone: 'bg-teal-50 text-teal-700',
      action: () => onNavigate(canAccessSection('categories', role) ? 'categories' : 'pos'),
    },
    {
      label: 'Total Customers',
      value: customers.length.toLocaleString(),
      subtext: 'Registered customer profiles',
      icon: Users,
      iconTone: 'bg-sky-50 text-sky-600',
      action: () => onNavigate('customers'),
    },
    isManagerOrAdmin
      ? {
          label: 'Total Suppliers',
          value: suppliers.length.toLocaleString(),
          subtext: `${purchases.length} purchase order(s)`,
          icon: Truck,
          iconTone: 'bg-indigo-50 text-indigo-600',
          action: () => onNavigate('suppliers'),
        }
      : {
          label: 'Total Invoices',
          value: sales.length.toLocaleString(),
          subtext: `${metrics.paidInvoicesCount} paid in full`,
          icon: ShoppingBag,
          iconTone: 'bg-indigo-50 text-indigo-600',
          action: () => onNavigate('invoices'),
        },
    {
      label: "Today's Sales",
      value: formatCurrency(metrics.todaySalesTotal, sym),
      subtext: `${metrics.todayInvoicesCount} invoice(s) today`,
      trendPct: metrics.todayTrendPct,
      trendLabel: 'vs yesterday',
      icon: DollarSign,
      iconTone: 'bg-emerald-50 text-[#059669]',
      action: () => onNavigate('invoices'),
    },
    {
      label: 'Monthly Sales',
      value: formatCurrency(metrics.monthlySalesTotal, sym),
      subtext: `${metrics.monthlyInvoicesCount} invoice(s) this month`,
      trendPct: metrics.monthlyTrendPct,
      trendLabel: 'vs last month',
      icon: TrendingUp,
      iconTone: 'bg-emerald-100/70 text-[#064E3B]',
      action: () => onNavigate(canAccessSection('reports', role) ? 'reports' : 'invoices'),
    },
    {
      label: 'Total Revenue',
      value: formatCurrency(metrics.totalRevenue, sym),
      subtext:
        sales.length > 0
          ? `${metrics.collectionRatePct.toFixed(0)}% collected (${sales.length} orders)`
          : 'No invoices recorded yet',
      icon: BarChart3,
      iconTone: 'bg-emerald-50 text-[#059669]',
      action: () => onNavigate(canAccessSection('reports', role) ? 'reports' : 'invoices'),
    },
    {
      label: 'Low Stock Products',
      value: metrics.lowStockProducts.length.toLocaleString(),
      subtext:
        metrics.lowStockProducts.length > 0
          ? `${metrics.outOfStockCount} out of stock · Needs restock`
          : 'All stock levels healthy',
      icon: AlertTriangle,
      iconTone:
        metrics.lowStockProducts.length > 0
          ? 'bg-amber-50 text-amber-600'
          : 'bg-emerald-50 text-[#059669]',
      action: () => onNavigate(canAccessSection('inventory', role) ? 'inventory' : 'pos'),
    },
  ];

  const quickActions = [
    {
      label: 'Add Product',
      description: 'New catalog SKU',
      icon: Package,
      visible: canAccessSection('products', role),
      accent: 'text-[#059669] bg-emerald-50',
      onClick: () => onNavigate('products', { openCreate: true }),
    },
    {
      label: 'Add Customer',
      description: 'Register buyer',
      icon: UserPlus,
      visible: canAccessSection('customers', role),
      accent: 'text-sky-600 bg-sky-50',
      onClick: () => onNavigate('customers', { openCreate: true }),
    },
    {
      label: 'Add Supplier',
      description: 'New vendor record',
      icon: Truck,
      visible: canAccessSection('suppliers', role),
      accent: 'text-indigo-600 bg-indigo-50',
      onClick: () => onNavigate('suppliers', { openCreate: true }),
    },
    {
      label: 'New Purchase',
      description: 'Restock inventory',
      icon: ShoppingBag,
      visible: canAccessSection('purchases', role),
      accent: 'text-amber-600 bg-amber-50',
      onClick: () => onNavigate('purchases', { openCreate: true }),
    },
    {
      label: 'Online Orders',
      description:
        metrics.pendingOrdersCount > 0
          ? `${metrics.pendingOrdersCount} pending`
          : 'Web storefront',
      icon: ClipboardList,
      visible: canAccessSection('orders', role),
      accent: 'text-emerald-800 bg-emerald-50',
      onClick: () => onNavigate('orders'),
    },
    {
      label: 'Open POS',
      description: 'Start billing',
      icon: ShoppingCart,
      visible: canAccessSection('pos', role),
      accent: 'text-white bg-[#059669]',
      onClick: () => onNavigate('pos'),
    },
    {
      label: 'View Reports',
      description: 'Sales & profit',
      icon: BarChart3,
      visible: canAccessSection('reports', role),
      accent: 'text-[#064E3B] bg-emerald-100/70',
      onClick: () => onNavigate('reports'),
    },
  ].filter((a) => a.visible);

  const maxTopRevenue = metrics.topProducts[0]?.revenue || 1;

  return (
    <div className="space-y-6">
      {/* Pending Online Orders Alert */}
      {canAccessSection('orders', role) && metrics.pendingOrdersCount > 0 && (
        <div className="bg-white border border-amber-200 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                {metrics.pendingOrdersCount} Pending Online{' '}
                {metrics.pendingOrdersCount === 1 ? 'Order' : 'Orders'} Awaiting Confirmation
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Confirm incoming storefront orders to deduct inventory stock, record audit logs,
                and generate linked invoices.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#087A45] hover:bg-[#075B35] rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Manage Online Orders
          </button>
        </div>
      )}

      {/* Onboarding Prompt when Firestore Catalog is Empty */}
      {isManagerOrAdmin && products.length === 0 && categories.length === 0 && (
        <div className="bg-white border border-emerald-200 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Your Grocery Catalog Is Ready for Setup
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Add your own categories and products, or load a starter grocery catalog into
              Firestore to explore POS, inventory logs, and reporting immediately.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeed}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#059669] hover:bg-[#047857] disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            {seeding ? 'Loading Catalog...' : 'Load Starter Catalog'}
          </button>
        </div>
      )}

      {/* 8 KPI Cards */}
      <section aria-label="Key store statistics">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((card) => {
            const Icon = card.icon;
            const hasTrend = card.trendPct !== null && card.trendPct !== undefined;
            const trendPositive = (card.trendPct ?? 0) >= 0;

            return (
              <button
                key={card.label}
                type="button"
                onClick={card.action}
                className="group text-left h-full bg-white border border-slate-200/80 hover:border-emerald-300 rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:shadow-md hover:-translate-y-0.5 transition-all duration-150 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3 w-full">
                  <span className="text-xs font-medium text-slate-500">{card.label}</span>
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${card.iconTone}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                </div>

                <div>
                  <p className="font-display text-2xl font-bold text-[#0F172A] tabular-nums tracking-tight truncate">
                    {card.value}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px]">
                    {hasTrend && (
                      <span
                        className={`inline-flex items-center gap-0.5 font-semibold font-mono tabular-nums ${
                          trendPositive ? 'text-[#059669]' : 'text-red-600'
                        }`}
                      >
                        {trendPositive ? (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDownRight className="w-3.5 h-3.5" />
                        )}
                        {trendPositive ? '+' : ''}
                        {card.trendPct!.toFixed(1)}% {card.trendLabel}
                      </span>
                    )}
                    {!hasTrend && <span className="text-slate-500">{card.subtext}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Quick Actions Bar */}
      <section
        aria-label="Quick actions"
        className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
      >
        <div className="flex items-center justify-between mb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Quick Actions</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Jump directly to common store operations
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                className="group flex items-center gap-3 p-3 rounded-xl border border-slate-200/80 bg-slate-50/50 hover:bg-white hover:border-emerald-300 hover:shadow-xs transition-all duration-150 text-left"
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${action.accent}`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate group-hover:text-[#059669] transition-colors">
                    {action.label}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">{action.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Analytics Section: Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Daily Sales (Last 14 Days)</h2>
              <p className="text-xs text-slate-500 mt-0.5">Timezone: {tz}</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-bold font-mono tabular-nums text-[#059669]">
                {formatCurrency(metrics.fourteenDayTotal, sym)}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                Avg {formatCurrency(metrics.fourteenDayTotal / 14, sym)} / day
              </p>
            </div>
          </div>
          <SimpleBarChart
            data={metrics.dailyChart}
            currencySymbol={sym}
            primaryLabel="Daily Sales"
          />
        </section>

        <section className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Monthly Revenue (Last 6 Months)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Aggregated from Firestore invoices</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-bold font-mono tabular-nums text-[#064E3B]">
                {formatCurrency(metrics.sixMonthTotal, sym)}
              </p>
              <p className="text-[11px] text-slate-500">6-month cumulative</p>
            </div>
          </div>
          <SimpleBarChart
            data={metrics.monthlyChart}
            currencySymbol={sym}
            primaryLabel="Monthly Revenue"
          />
        </section>
      </div>

      {/* Analytics Secondary Row: Top Selling Products + Sales Performance Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Top-Selling Products</h2>
              <p className="text-xs text-slate-500 mt-0.5">Ranked by cumulative sales revenue</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(isManagerOrAdmin ? 'reports' : 'pos')}
              className="text-xs font-semibold text-[#059669] hover:text-[#047857] whitespace-nowrap"
            >
              {isManagerOrAdmin ? 'Full Report' : 'Open POS'}
            </button>
          </div>
          {metrics.topProducts.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Top-selling items will appear once POS sales are recorded.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {metrics.topProducts.map((tp, idx) => {
                const sharePct = Math.max(6, Math.round((tp.revenue / maxTopRevenue) * 100));
                return (
                  <div
                    key={tp.productId}
                    className="px-5 py-3.5 flex items-center gap-3.5 hover:bg-slate-50/70 transition-colors"
                  >
                    <span className="w-5 text-xs font-mono tabular-nums font-semibold text-slate-400">
                      {idx + 1}.
                    </span>
                    <ImageWithFallback
                      src={tp.imageUrl}
                      alt={tp.name}
                      className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                      fallbackClassName="w-10 h-10 rounded-xl bg-emerald-50 text-[#059669] flex items-center justify-center border border-emerald-100 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-slate-900 truncate">{tp.name}</p>
                        <p className="text-sm font-bold font-mono tabular-nums text-[#059669] shrink-0">
                          {formatCurrency(tp.revenue, sym)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 mt-1.5">
                        <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#059669] rounded-full"
                            style={{ width: `${sharePct}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                          {tp.qty} {tp.unit} sold
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">Sales Performance Overview</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Live totals across {sales.length} Firestore invoice(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('invoices')}
                className="text-xs font-semibold text-[#059669] hover:text-[#047857]"
              >
                Invoices
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 mt-5">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <p className="text-[11px] text-slate-500">Average Order Value</p>
                <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {formatCurrency(metrics.avgOrderValue, sym)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <p className="text-[11px] text-slate-500">Units Sold</p>
                <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {metrics.totalUnitsSold.toLocaleString()}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
                <p className="text-[11px] text-emerald-800">Collected Payments</p>
                <p className="text-base font-bold font-mono tabular-nums text-[#059669] mt-1">
                  {formatCurrency(metrics.totalCollected, sym)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                <p className="text-[11px] text-slate-500">Outstanding Dues</p>
                <p className="text-base font-bold font-mono tabular-nums text-amber-700 mt-1">
                  {formatCurrency(Math.max(0, metrics.totalRevenue - metrics.totalCollected), sym)}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600">Payment Collection Progress</span>
              <span className="font-mono tabular-nums font-semibold text-[#059669]">
                {metrics.collectionRatePct.toFixed(1)}%
              </span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#059669] rounded-full transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, metrics.collectionRatePct))}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
              {metrics.paidInvoicesCount} of {sales.length} invoices settled in full
            </p>
          </div>
        </section>
      </div>

      {/* Bottom Operational Grids: Recent Activity + Low Stock Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Recent Activity Table */}
        <section className="xl:col-span-7 bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Recent Transactions</h2>
              <p className="text-xs text-slate-500 mt-0.5">Latest POS invoices &amp; payment statuses</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-xs font-semibold text-[#059669] hover:text-[#047857] whitespace-nowrap"
            >
              View All Invoices
            </button>
          </div>
          {sales.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No sales recorded yet. Complete a sale in POS to see live transactions.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Invoice Number</th>
                    <th className="py-2.5 px-4">Customer</th>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4 text-right">Total Amount</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {sales.slice(0, 6).map((sale) => (
                    <tr key={sale.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                        {sale.invoiceNumber}
                      </td>
                      <td className="py-3 px-4 text-xs sm:text-sm text-slate-700 truncate max-w-[140px]">
                        {sale.customerName}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateOnly(sale.createdAt || sale.saleDate, tz)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(sale.totalAmount, sym)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {sale.paymentStatus === 'Paid' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 text-[#059669] border border-emerald-200/70">
                            <CheckCircle2 className="w-3 h-3" />
                            Paid
                          </span>
                        ) : sale.paymentStatus === 'Partially Paid' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200/70">
                            <AlertTriangle className="w-3 h-3" />
                            Partial
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-red-50 text-red-700 border border-red-200/70">
                            <AlertTriangle className="w-3 h-3" />
                            Unpaid
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPreviewSale(sale)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-emerald-300 hover:text-[#059669] rounded-lg transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Dedicated Low-Stock Alerts Section */}
        <section className="xl:col-span-5 bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Low-Stock Alerts</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {metrics.lowStockProducts.length} item(s) at or below minimum threshold
              </p>
            </div>
            {isManagerOrAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-semibold text-[#059669] hover:text-[#047857] whitespace-nowrap"
              >
                Manage Stock
              </button>
            )}
          </div>
          {metrics.lowStockProducts.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#059669] flex items-center justify-center">
                <Boxes className="w-5 h-5" />
              </div>
              <span>Every product is stocked above its minimum threshold.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {metrics.lowStockProducts.slice(0, 6).map((p) => {
                const isOut = p.stock <= 0;
                return (
                  <div
                    key={p.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-amber-50/20 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <ImageWithFallback
                        src={p.imageUrl}
                        alt={p.name}
                        className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                        fallbackClassName="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-medium text-slate-900 truncate">
                          {p.name}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] font-mono tabular-nums">
                          <span className={isOut ? 'text-red-600 font-semibold' : 'text-amber-700 font-semibold'}>
                            Avail: {p.stock} {p.unit}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-500">Min: {p.minStock}</span>
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-sans font-medium ${
                              isOut
                                ? 'bg-red-50 text-red-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {isOut ? 'Out of Stock' : 'Low Stock'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isManagerOrAdmin && (
                      <button
                        type="button"
                        onClick={() => onNavigate('purchases', { openCreate: true })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Restock
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Recent Purchases (Admin & Manager) or Cashier Quick Card */}
      {isManagerOrAdmin ? (
        <section className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Recent Supplier Purchases</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Incoming restock orders and supplier payment status
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('purchases')}
              className="text-xs font-semibold text-[#059669] hover:text-[#047857] whitespace-nowrap"
            >
              View Purchases
            </button>
          </div>
          {purchases.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No supplier purchases recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Order No</th>
                    <th className="py-2.5 px-4">Supplier</th>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {purchases.slice(0, 5).map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                        {po.purchaseNumber}
                      </td>
                      <td className="py-3 px-4 text-slate-700 truncate max-w-[180px]">
                        {po.supplierName}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateOnly(po.createdAt || po.purchaseDate, tz)}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md font-medium ${
                            po.paymentStatus === 'Paid'
                              ? 'bg-emerald-50 text-[#059669]'
                              : po.paymentStatus === 'Partially Paid'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {po.paymentStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(po.totalAmount, sym)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="bg-white border border-slate-200/80 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Cashier Counter Workspace</h2>
            <p className="text-sm text-slate-600 mt-1">
              Launch the Point of Sale counter to scan barcodes, process customer payments, and
              print receipts.
            </p>
            <p className="text-xs text-slate-400 mt-2">
              Last sync: {formatDateTime(new Date(), tz)}
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-xl transition-colors"
            >
              Open Sales / POS
            </button>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors"
            >
              Browse Invoices
            </button>
          </div>
        </section>
      )}

      {/* Quick Invoice Preview Modal from Recent Activity */}
      <InvoicePreviewModal
        sale={previewSale}
        items={previewSaleItems}
        settings={settings}
        onClose={() => setPreviewSale(null)}
      />
    </div>
  );
}
