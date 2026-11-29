import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useStoreData } from '../../context/StoreDataContext';
import { exportToCsv, formatCurrency, formatDateTime, getDateInTimezone, getMonthKey, toJsDate } from '../../lib/format';
import { SimpleBarChart, type ChartDatum } from '../ui/Charts';
import { StockAuditLogPanel } from './StockAuditLogPanel';

type ReportTab =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'product_sales'
  | 'purchases'
  | 'inventory'
  | 'low_stock'
  | 'audit_log'
  | 'profit';

const REPORT_TABS: { id: ReportTab; label: string }[] = [
  { id: 'daily', label: 'Daily Sales' },
  { id: 'weekly', label: 'Weekly Sales' },
  { id: 'monthly', label: 'Monthly Sales' },
  { id: 'yearly', label: 'Yearly Sales' },
  { id: 'product_sales', label: 'Product Sales' },
  { id: 'purchases', label: 'Purchase Report' },
  { id: 'inventory', label: 'Inventory Report' },
  { id: 'low_stock', label: 'Low-Stock Report' },
  { id: 'audit_log', label: 'Stock Audit Log' },
  { id: 'profit', label: 'Profit Report' },
];

function getWeekKey(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3) return dateStr;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function ReportsView() {
  const { products, purchases, sales, saleItems, inventoryMovements, settings } = useStoreData();

  const sym = settings.currencySymbol || '৳';
  const tz = settings.timezone || 'Asia/Dhaka';
  const today = getDateInTimezone(new Date(), tz);
  const thirtyDaysAgo = (() => {
    const [y, m, d] = today.split('-').map(Number);
    return getDateInTimezone(new Date(Date.UTC(y, m - 1, d - 30, 12, 0, 0)), 'UTC');
  })();

  const [tab, setTab] = useState<ReportTab>('daily');
  const [startDate, setStartDate] = useState(thirtyDaysAgo);
  const [endDate, setEndDate] = useState(today);
  const invertedRange = Boolean(startDate && endDate && startDate > endDate);

  const filteredSales = useMemo(
    () =>
      sales.filter((s) => {
        const d = s.saleDate || '';
        return (!startDate || d >= startDate) && (!endDate || d <= endDate);
      }),
    [sales, startDate, endDate]
  );

  const filteredSaleItems = useMemo(() => {
    const validSaleIds = new Set(filteredSales.map((s) => s.id));
    return saleItems.filter((item) => validSaleIds.has(item.saleId));
  }, [saleItems, filteredSales]);

  const filteredPurchases = useMemo(
    () =>
      purchases.filter((p) => {
        const d = p.purchaseDate || '';
        return (!startDate || d >= startDate) && (!endDate || d <= endDate);
      }),
    [purchases, startDate, endDate]
  );

  // Sales Period Grouping (Daily / Weekly / Monthly / Yearly)
  const periodSalesRows = useMemo(() => {
    const map = new Map<
      string,
      { period: string; orders: number; subtotal: number; discount: number; tax: number; revenue: number; collected: number }
    >();

    for (const s of filteredSales) {
      let key = s.saleDate;
      if (tab === 'weekly') key = getWeekKey(s.saleDate);
      else if (tab === 'monthly') key = getMonthKey(s.saleDate);
      else if (tab === 'yearly') key = s.saleDate.slice(0, 4);

      const cur = map.get(key) || {
        period: key,
        orders: 0,
        subtotal: 0,
        discount: 0,
        tax: 0,
        revenue: 0,
        collected: 0,
      };
      cur.orders += 1;
      cur.subtotal += s.subtotal || 0;
      cur.discount += s.discount || 0;
      cur.tax += s.taxAmount || 0;
      cur.revenue += s.totalAmount || 0;
      cur.collected += s.paidAmount || 0;
      map.set(key, cur);
    }

    return Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period));
  }, [filteredSales, tab]);

  // Product Sales Aggregation
  const productSalesRows = useMemo(() => {
    const map = new Map<
      string,
      { productId: string; name: string; qty: number; revenue: number; cogs: number; profit: number }
    >();
    for (const it of filteredSaleItems) {
      const cur = map.get(it.productId) || {
        productId: it.productId,
        name: it.productName,
        qty: 0,
        revenue: 0,
        cogs: 0,
        profit: 0,
      };
      const itemCogs = (it.purchasePrice || 0) * (it.quantity || 0);
      cur.qty += it.quantity || 0;
      cur.revenue += it.lineTotal || 0;
      cur.cogs += itemCogs;
      cur.profit += (it.lineTotal || 0) - itemCogs;
      map.set(it.productId, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [filteredSaleItems]);

  // Financial & Profit Summary
  const profitSummary = useMemo(() => {
    const netSalesExTax = filteredSales.reduce(
      (sum, s) => sum + ((s.subtotal || 0) - (s.discount || 0)),
      0
    );
    const grossBilledRevenue = filteredSales.reduce((sum, s) => sum + (s.totalAmount || 0), 0);
    const totalTaxCollected = filteredSales.reduce((sum, s) => sum + (s.taxAmount || 0), 0);
    const totalDiscounts = filteredSales.reduce((sum, s) => sum + (s.discount || 0), 0);
    const cogs = filteredSaleItems.reduce(
      (sum, it) => sum + (it.purchasePrice || 0) * (it.quantity || 0),
      0
    );
    // Gross Profit = Net Sales (excluding pass-through VAT/Tax) - Cost of Goods Sold
    const grossProfit = netSalesExTax - cogs;
    const grossMarginPct = netSalesExTax > 0 ? (grossProfit / netSalesExTax) * 100 : 0;
    const totalPurchaseSpend = filteredPurchases.reduce((sum, p) => sum + (p.totalAmount || 0), 0);

    // Profit by date for chart
    const dailyProfitMap = new Map<string, { revenue: number; cogs: number }>();
    for (const s of filteredSales) {
      const cur = dailyProfitMap.get(s.saleDate) || { revenue: 0, cogs: 0 };
      cur.revenue += (s.subtotal || 0) - (s.discount || 0);
      dailyProfitMap.set(s.saleDate, cur);
    }
    for (const it of filteredSaleItems) {
      const cur = dailyProfitMap.get(it.saleDate) || { revenue: 0, cogs: 0 };
      cur.cogs += (it.purchasePrice || 0) * (it.quantity || 0);
      dailyProfitMap.set(it.saleDate, cur);
    }
    const profitChart: ChartDatum[] = Array.from(dailyProfitMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, vals]) => ({
        label: date.slice(5),
        value: Number(vals.revenue.toFixed(2)),
        secondaryValue: Number((vals.revenue - vals.cogs).toFixed(2)),
      }));

    return {
      netSalesExTax,
      grossBilledRevenue,
      totalTaxCollected,
      totalDiscounts,
      cogs,
      grossProfit,
      grossMarginPct,
      totalPurchaseSpend,
      profitChart,
    };
  }, [filteredSales, filteredSaleItems, filteredPurchases]);

  const lowStockRows = useMemo(
    () => products.filter((p) => p.stock <= p.minStock),
    [products]
  );

  const inventoryValuation = useMemo(
    () =>
      products.reduce(
        (acc, p) => ({
          costValue: acc.costValue + p.stock * p.purchasePrice,
          retailValue: acc.retailValue + p.stock * p.sellingPrice,
          totalUnits: acc.totalUnits + p.stock,
        }),
        { costValue: 0, retailValue: 0, totalUnits: 0 }
      ),
    [products]
  );

  const handleExportCsv = () => {
    if (tab === 'daily' || tab === 'weekly' || tab === 'monthly' || tab === 'yearly') {
      exportToCsv(
        `${tab}_sales_report_${startDate}_to_${endDate}.csv`,
        ['Period', 'Invoices', 'Subtotal', 'Discount', 'Tax', 'Total Revenue', 'Collected'],
        periodSalesRows.map((r) => [
          r.period,
          r.orders,
          r.subtotal.toFixed(2),
          r.discount.toFixed(2),
          r.tax.toFixed(2),
          r.revenue.toFixed(2),
          r.collected.toFixed(2),
        ])
      );
      return;
    }

    if (tab === 'product_sales') {
      exportToCsv(
        `product_sales_report_${startDate}_to_${endDate}.csv`,
        ['Product', 'Units Sold', 'Sales Revenue', 'COGS', 'Gross Profit'],
        productSalesRows.map((r) => [
          r.name,
          r.qty,
          r.revenue.toFixed(2),
          r.cogs.toFixed(2),
          r.profit.toFixed(2),
        ])
      );
      return;
    }

    if (tab === 'purchases') {
      exportToCsv(
        `purchase_report_${startDate}_to_${endDate}.csv`,
        ['PO Number', 'Date', 'Supplier', 'Subtotal', 'Discount', 'Total', 'Paid', 'Due', 'Status'],
        filteredPurchases.map((p) => [
          p.purchaseNumber,
          p.purchaseDate,
          p.supplierName,
          p.subtotal.toFixed(2),
          p.discount.toFixed(2),
          p.totalAmount.toFixed(2),
          p.paidAmount.toFixed(2),
          p.dueAmount.toFixed(2),
          p.paymentStatus,
        ])
      );
      return;
    }

    if (tab === 'inventory' || tab === 'low_stock') {
      const source = tab === 'low_stock' ? lowStockRows : products;
      exportToCsv(
        `${tab}_report_${today}.csv`,
        ['Barcode', 'Product', 'Category', 'Unit', 'Stock', 'Min Stock', 'Purchase Price', 'Selling Price', 'Stock Cost Value'],
        source.map((p) => [
          p.barcode,
          p.name,
          p.categoryName,
          p.unit,
          p.stock,
          p.minStock,
          p.purchasePrice.toFixed(2),
          p.sellingPrice.toFixed(2),
          (p.stock * p.purchasePrice).toFixed(2),
        ])
      );
      return;
    }

    if (tab === 'audit_log') {
      const logsInRange = inventoryMovements.filter((m) => {
        const d = getDateInTimezone(toJsDate(m.createdAt), tz);
        return (!startDate || d >= startDate) && (!endDate || d <= endDate);
      });
      exportToCsv(
        `stock_audit_log_${startDate}_to_${endDate}.csv`,
        ['Timestamp', 'Action Type', 'Product', 'Previous Stock', 'Change', 'New Stock', 'Performed By', 'User ID', 'Reference ID', 'Reason'],
        logsInRange.map((m) => [
          formatDateTime(m.createdAt, tz),
          m.type,
          m.productName,
          m.previousStock,
          m.quantityChange,
          m.newStock,
          m.actorName,
          m.createdBy,
          m.referenceId,
          m.reason,
        ])
      );
      return;
    }

    if (tab === 'profit') {
      exportToCsv(
        `profit_report_${startDate}_to_${endDate}.csv`,
        ['Metric', 'Amount'],
        [
          ['Net Sales Revenue (Excl. Tax)', profitSummary.netSalesExTax.toFixed(2)],
          ['Tax Collected', profitSummary.totalTaxCollected.toFixed(2)],
          ['Gross Billed Sales', profitSummary.grossBilledRevenue.toFixed(2)],
          ['Total Discounts Given', profitSummary.totalDiscounts.toFixed(2)],
          ['Cost of Goods Sold (COGS)', profitSummary.cogs.toFixed(2)],
          ['Gross Profit (Net Sales - COGS)', profitSummary.grossProfit.toFixed(2)],
          ['Gross Margin (%)', profitSummary.grossMarginPct.toFixed(2)],
          ['Supplier Purchases Spend (Inventory Restock)', profitSummary.totalPurchaseSpend.toFixed(2)],
        ]
      );
    }
  };

  const chartData: ChartDatum[] = useMemo(() => {
    if (tab === 'daily' || tab === 'weekly' || tab === 'monthly' || tab === 'yearly') {
      return periodSalesRows.map((r) => ({ label: r.period, value: r.revenue }));
    }
    if (tab === 'product_sales') {
      return productSalesRows.slice(0, 10).map((r) => ({
        label: r.name.length > 12 ? `${r.name.slice(0, 10)}..` : r.name,
        value: r.revenue,
        secondaryValue: r.profit,
      }));
    }
    if (tab === 'purchases') {
      const byDate = new Map<string, number>();
      for (const p of filteredPurchases) {
        byDate.set(p.purchaseDate, (byDate.get(p.purchaseDate) || 0) + p.totalAmount);
      }
      return Array.from(byDate.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([d, v]) => ({ label: d.slice(5), value: v }));
    }
    if (tab === 'profit') {
      return profitSummary.profitChart;
    }
    return [];
  }, [tab, periodSalesRows, productSalesRows, filteredPurchases, profitSummary.profitChart]);

  return (
    <div className="space-y-5">
      {/* Report Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {REPORT_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          {tab !== 'inventory' && tab !== 'low_stock' ? (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-2 text-slate-600">
                <span>From</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono text-slate-800"
                />
              </label>
              <label className="flex items-center gap-2 text-slate-600">
                <span>To</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono text-slate-800"
                />
              </label>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Live snapshot of current warehouse &amp; shelf stock levels.
            </p>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        {invertedRange && tab !== 'inventory' && tab !== 'low_stock' && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
            <span>The start date is after the end date, so no transactions match this range.</span>
            <button
              type="button"
              onClick={() => {
                setStartDate(endDate);
                setEndDate(startDate);
              }}
              className="font-medium underline hover:no-underline whitespace-nowrap"
            >
              Swap Dates
            </button>
          </div>
        )}
      </div>

      {/* Profit Summary Cards */}
      {tab === 'profit' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Net Sales Revenue (Excl. Tax)</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatCurrency(profitSummary.netSalesExTax, sym)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Tax: {formatCurrency(profitSummary.totalTaxCollected, sym)} · Discounts:{' '}
              {formatCurrency(profitSummary.totalDiscounts, sym)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Cost of Goods Sold (COGS)</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatCurrency(profitSummary.cogs, sym)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Calculated from item purchase cost at sale time
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Gross Profit</p>
            <p
              className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                profitSummary.grossProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {formatCurrency(profitSummary.grossProfit, sym)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Gross Margin: {profitSummary.grossMarginPct.toFixed(1)}%
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Supplier Purchase Outflow</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatCurrency(profitSummary.totalPurchaseSpend, sym)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Inventory restocking spend in selected period
            </p>
          </div>
        </div>
      )}

      {/* Inventory Valuation Summary */}
      {tab === 'inventory' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Total Stock Units</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {inventoryValuation.totalUnits.toLocaleString()}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Inventory Cost Value</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatCurrency(inventoryValuation.costValue, sym)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Estimated Retail Value</p>
            <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {formatCurrency(inventoryValuation.retailValue, sym)}
            </p>
          </div>
        </div>
      )}

      {/* Chart Section */}
      {tab !== 'inventory' && tab !== 'low_stock' && tab !== 'audit_log' && (
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">
            {REPORT_TABS.find((t) => t.id === tab)?.label} Overview
          </h2>
          <SimpleBarChart
            data={chartData}
            currencySymbol={sym}
            primaryLabel={
              tab === 'purchases'
                ? 'Purchase Spend'
                : tab === 'profit'
                ? 'Net Sales'
                : 'Revenue'
            }
            secondaryLabel={
              tab === 'profit'
                ? 'Gross Profit'
                : tab === 'product_sales'
                ? 'Gross Profit'
                : undefined
            }
          />
        </section>
      )}

      {tab === 'audit_log' ? (
        <StockAuditLogPanel
          externalStartDate={startDate}
          externalEndDate={endDate}
          hideDateControls
          hideExportButton
        />
      ) : (
      /* Detailed Report Table */
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {(tab === 'daily' || tab === 'weekly' || tab === 'monthly' || tab === 'yearly') && (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Period</th>
                  <th className="py-3 px-4 text-right">Invoices</th>
                  <th className="py-3 px-4 text-right">Subtotal</th>
                  <th className="py-3 px-4 text-right">Discount</th>
                  <th className="py-3 px-4 text-right">Tax</th>
                  <th className="py-3 px-4 text-right">Total Sales</th>
                  <th className="py-3 px-4 text-right">Collected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {periodSalesRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No sales data in selected date range.
                    </td>
                  </tr>
                ) : (
                  periodSalesRows.map((r) => (
                    <tr key={r.period} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900">
                        {r.period}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{r.orders}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatCurrency(r.subtotal, sym)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                        {formatCurrency(r.discount, sym)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                        {formatCurrency(r.tax, sym)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-700">
                        {formatCurrency(r.revenue, sym)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatCurrency(r.collected, sym)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {(tab === 'product_sales' || tab === 'profit') && (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4 text-right">Units Sold</th>
                  <th className="py-3 px-4 text-right">Sales Revenue</th>
                  <th className="py-3 px-4 text-right">COGS</th>
                  <th className="py-3 px-4 text-right">Gross Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {productSalesRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No product sales in selected date range.
                    </td>
                  </tr>
                ) : (
                  productSalesRows.map((r) => (
                    <tr key={r.productId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-slate-900">{r.name}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{r.qty}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatCurrency(r.revenue, sym)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                        {formatCurrency(r.cogs, sym)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-medium ${
                          r.profit >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {formatCurrency(r.profit, sym)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {tab === 'profit' && productSalesRows.length > 0 && (
                <tfoot className="border-t border-slate-200 bg-slate-50 text-xs">
                  <tr>
                    <td colSpan={2} className="py-2.5 px-4 font-medium text-slate-600">
                      Gross Product Subtotal (before invoice-level discounts)
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                      {formatCurrency(
                        productSalesRows.reduce((s, r) => s + r.revenue, 0),
                        sym
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(profitSummary.cogs, sym)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatCurrency(
                        productSalesRows.reduce((s, r) => s + r.profit, 0),
                        sym
                      )}
                    </td>
                  </tr>
                  {profitSummary.totalDiscounts > 0 && (
                    <tr>
                      <td colSpan={4} className="py-2 px-4 text-slate-600">
                        Less: Invoice-Level Discounts
                      </td>
                      <td className="py-2 px-4 text-right font-mono tabular-nums text-red-600">
                        - {formatCurrency(profitSummary.totalDiscounts, sym)}
                      </td>
                    </tr>
                  )}
                  <tr className="border-t border-slate-200 font-bold text-slate-900">
                    <td colSpan={2} className="py-2.5 px-4">
                      Net Gross Profit (Excl. Tax)
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(profitSummary.netSalesExTax, sym)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(profitSummary.cogs, sym)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums ${
                        profitSummary.grossProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {formatCurrency(profitSummary.grossProfit, sym)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}

          {tab === 'purchases' && (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Order No</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Supplier</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Paid</th>
                  <th className="py-3 px-4 text-right">Due</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPurchases.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No purchases in selected date range.
                    </td>
                  </tr>
                ) : (
                  filteredPurchases.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs">{po.purchaseNumber}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{po.purchaseDate}</td>
                      <td className="py-3 px-4 font-medium text-slate-900">{po.supplierName}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatCurrency(po.totalAmount, sym)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                        {formatCurrency(po.paidAmount, sym)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-red-600">
                        {formatCurrency(po.dueAmount, sym)}
                      </td>
                      <td className="py-3 px-4 text-xs">{po.paymentStatus}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {(tab === 'inventory' || tab === 'low_stock') && (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4 text-right">Min Stock</th>
                  <th className="py-3 px-4 text-right">Cost Price</th>
                  <th className="py-3 px-4 text-right">Stock Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(tab === 'low_stock' ? lowStockRows : products).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      No matching inventory items.
                    </td>
                  </tr>
                ) : (
                  (tab === 'low_stock' ? lowStockRows : products).map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-slate-900">{p.name}</td>
                      <td className="py-3 px-4 text-slate-600">{p.categoryName}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {p.stock} {p.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                        {p.minStock}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatCurrency(p.purchasePrice, sym)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                        {formatCurrency(p.stock * p.purchasePrice, sym)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
      )}
    </div>
  );
}
