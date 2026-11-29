import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Download,
  Eye,
  Filter,
  RotateCcw,
  Search,
  User,
} from 'lucide-react';
import { useStoreData } from '../../context/StoreDataContext';
import { exportToCsv, formatDateTime, getDateInTimezone, toJsDate } from '../../lib/format';
import type { InventoryMovement, InventoryMovementType } from '../../types';
import { DataTablePagination } from '../ui/DataTablePagination';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';

export type AuditActionFilter =
  | 'all'
  | 'manual'
  | 'stock_in'
  | 'stock_out'
  | 'adjustment'
  | 'sale'
  | 'purchase';

interface StockAuditLogPanelProps {
  selectedProductId?: string;
  onSelectProductId?: (productId: string) => void;
  externalStartDate?: string;
  externalEndDate?: string;
  hideDateControls?: boolean;
  hideExportButton?: boolean;
}

const ACTION_BADGE_MAP: Record<
  InventoryMovementType,
  { label: string; badgeClass: string; category: string }
> = {
  stock_in: {
    label: 'Manual · Stock In',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    category: 'Manual Adjustment',
  },
  stock_out: {
    label: 'Manual · Stock Out',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    category: 'Manual Adjustment',
  },
  adjustment: {
    label: 'Manual · Exact Adjust',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    category: 'Manual Adjustment',
  },
  sale: {
    label: 'POS Sale',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    category: 'Sale',
  },
  purchase: {
    label: 'Purchase Restock',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    category: 'Purchase',
  },
};

export function StockAuditLogPanel({
  selectedProductId = 'all',
  onSelectProductId,
  externalStartDate,
  externalEndDate,
  hideDateControls = false,
  hideExportButton = false,
}: StockAuditLogPanelProps) {
  const { products, inventoryMovements, sales, purchases, staffUsers, settings } = useStoreData();

  const tz = settings.timezone || 'Asia/Dhaka';

  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<AuditActionFilter>('all');
  const [actorFilter, setActorFilter] = useState('all');
  const [productFilter, setProductFilter] = useState(selectedProductId);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [detailEntry, setDetailEntry] = useState<InventoryMovement | null>(null);
  const pageSize = 12;

  useEffect(() => {
    setProductFilter(selectedProductId);
    setPage(1);
  }, [selectedProductId]);

  const effectiveStart = externalStartDate !== undefined ? externalStartDate : startDate;
  const effectiveEnd = externalEndDate !== undefined ? externalEndDate : endDate;

  const productLookup = useMemo(() => {
    const map = new Map<string, { barcode: string; unit: string; currentStock: number }>();
    for (const p of products) {
      map.set(p.id, { barcode: p.barcode, unit: p.unit, currentStock: p.stock });
    }
    return map;
  }, [products]);

  const saleLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sales) {
      map.set(s.id, s.invoiceNumber);
    }
    return map;
  }, [sales]);

  const purchaseLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const po of purchases) {
      map.set(po.id, po.purchaseNumber);
    }
    return map;
  }, [purchases]);

  const staffLookup = useMemo(() => {
    const map = new Map<string, { email: string; role: string }>();
    for (const u of staffUsers) {
      map.set(u.uid, { email: u.email, role: u.role });
      map.set(u.id, { email: u.email, role: u.role });
    }
    return map;
  }, [staffUsers]);

  const distinctActors = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of inventoryMovements) {
      if (!map.has(m.createdBy)) {
        map.set(m.createdBy, m.actorName || m.createdBy);
      }
    }
    return Array.from(map.entries())
      .map(([uid, name]) => ({ uid, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [inventoryMovements]);

  const resolveReferenceLabel = (m: InventoryMovement): string => {
    if (m.type === 'sale' && m.referenceId) {
      return saleLookup.get(m.referenceId) || `Sale ${m.referenceId.slice(0, 8)}`;
    }
    if (m.type === 'purchase' && m.referenceId) {
      return purchaseLookup.get(m.referenceId) || `PO ${m.referenceId.slice(0, 8)}`;
    }
    if (m.referenceId && m.referenceId === m.productId) {
      return 'Product Record';
    }
    return 'Manual Entry';
  };

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventoryMovements.filter((m) => {
      if (actionFilter === 'manual') {
        if (m.type !== 'stock_in' && m.type !== 'stock_out' && m.type !== 'adjustment') {
          return false;
        }
      } else if (actionFilter !== 'all' && m.type !== actionFilter) {
        return false;
      }

      if (actorFilter !== 'all' && m.createdBy !== actorFilter) return false;
      if (productFilter !== 'all' && m.productId !== productFilter) return false;

      if (effectiveStart || effectiveEnd) {
        const logDate = getDateInTimezone(toJsDate(m.createdAt), tz);
        if (effectiveStart && logDate < effectiveStart) return false;
        if (effectiveEnd && logDate > effectiveEnd) return false;
      }

      if (q) {
        const prodMeta = productLookup.get(m.productId);
        const refLabel = resolveReferenceLabel(m).toLowerCase();
        const staffMeta = staffLookup.get(m.createdBy);
        const matches =
          m.productName.toLowerCase().includes(q) ||
          m.reason.toLowerCase().includes(q) ||
          m.actorName.toLowerCase().includes(q) ||
          m.createdBy.toLowerCase().includes(q) ||
          m.type.toLowerCase().includes(q) ||
          refLabel.includes(q) ||
          (prodMeta?.barcode.toLowerCase().includes(q) ?? false) ||
          (staffMeta?.email.toLowerCase().includes(q) ?? false);
        if (!matches) return false;
      }

      return true;
    });
  }, [
    inventoryMovements,
    actionFilter,
    actorFilter,
    productFilter,
    effectiveStart,
    effectiveEnd,
    search,
    tz,
    productLookup,
    staffLookup,
    saleLookup,
    purchaseLookup,
  ]);

  const summaryStats = useMemo(() => {
    let added = 0;
    let deducted = 0;
    let manualCount = 0;
    let saleCount = 0;
    let purchaseCount = 0;

    for (const m of filteredLogs) {
      if (m.quantityChange > 0) added += m.quantityChange;
      else deducted += Math.abs(m.quantityChange);

      if (m.type === 'sale') saleCount += 1;
      else if (m.type === 'purchase') purchaseCount += 1;
      else manualCount += 1;
    }

    return {
      totalEvents: filteredLogs.length,
      manualCount,
      saleCount,
      purchaseCount,
      added: Number(added.toFixed(4)),
      deducted: Number(deducted.toFixed(4)),
      netDelta: Number((added - deducted).toFixed(4)),
    };
  }, [filteredLogs]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedLogs = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredLogs.slice(start, start + pageSize);
  }, [filteredLogs, safePage]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    actionFilter !== 'all' ||
    actorFilter !== 'all' ||
    productFilter !== 'all' ||
    (!hideDateControls && Boolean(startDate || endDate));

  const resetFilters = () => {
    setSearch('');
    setActionFilter('all');
    setActorFilter('all');
    setProductFilter('all');
    onSelectProductId?.('all');
    if (!hideDateControls) {
      setStartDate('');
      setEndDate('');
    }
    setPage(1);
  };

  const handleExportCsv = () => {
    exportToCsv(
      `stock_audit_log_${getDateInTimezone(new Date(), tz)}.csv`,
      [
        'Timestamp',
        'Action Type',
        'Product',
        'Barcode',
        'Unit',
        'Previous Stock',
        'Quantity Change',
        'New Stock',
        'Performed By',
        'User ID',
        'Reference',
        'Reason',
      ],
      filteredLogs.map((m) => {
        const meta = productLookup.get(m.productId);
        return [
          formatDateTime(m.createdAt, tz),
          ACTION_BADGE_MAP[m.type]?.label || m.type,
          m.productName,
          meta?.barcode || '',
          meta?.unit || '',
          m.previousStock,
          m.quantityChange,
          m.newStock,
          m.actorName,
          m.createdBy,
          resolveReferenceLabel(m),
          m.reason,
        ];
      })
    );
  };

  return (
    <div className="space-y-4">
      {/* Audit Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500">Logged Events</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {summaryStats.totalEvents}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {summaryStats.manualCount} manual · {summaryStats.saleCount} sales · {summaryStats.purchaseCount} purchases
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500">Stock Added (+)</p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            +{summaryStats.added}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Purchases, stock-in &amp; upward edits</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500">Stock Deducted (-)</p>
          <p className="text-xl font-bold font-mono tabular-nums text-red-600 mt-1">
            -{summaryStats.deducted}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">POS sales, stock-out &amp; downward edits</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500">Net Stock Change</p>
          <p
            className={`text-xl font-bold font-mono tabular-nums mt-1 ${
              summaryStats.netDelta >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {summaryStats.netDelta > 0 ? `+${summaryStats.netDelta}` : summaryStats.netDelta}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Immutable server-timestamped trail</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search product, barcode, user, invoice/PO ref, or reason..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value as AuditActionFilter);
                setPage(1);
              }}
              aria-label="Filter by action type"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">All Action Types</option>
              <option value="manual">All Manual Adjustments</option>
              <option value="stock_in">Manual · Stock In (+)</option>
              <option value="stock_out">Manual · Stock Out (-)</option>
              <option value="adjustment">Manual · Exact Adjust</option>
              <option value="sale">POS Sales</option>
              <option value="purchase">Supplier Purchases</option>
            </select>

            <select
              value={actorFilter}
              onChange={(e) => {
                setActorFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by staff user"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">All Users ({distinctActors.length})</option>
              {distinctActors.map((a) => (
                <option key={a.uid} value={a.uid}>
                  {a.name}
                </option>
              ))}
            </select>

            <select
              value={productFilter}
              onChange={(e) => {
                const next = e.target.value;
                setProductFilter(next);
                onSelectProductId?.(next);
                setPage(1);
              }}
              aria-label="Filter by product"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">All Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
          {!hideDateControls ? (
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                <Filter className="w-3.5 h-3.5" />
                Date:
              </span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
                aria-label="Audit start date"
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono text-xs text-slate-800"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
                aria-label="Audit end date"
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono text-xs text-slate-800"
              />
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Filtered by report date range ({effectiveStart || 'start'} → {effectiveEnd || 'today'})
            </p>
          )}

          <div className="flex items-center gap-2 ml-auto">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}

            {!hideExportButton && (
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredLogs.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export Audit CSV
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Audit Log Table */}
      {filteredLogs.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No matching audit log entries"
          description="Every manual stock adjustment, product stock edit, POS sale, and supplier purchase is automatically recorded here."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4 text-right">Prev Stock</th>
                  <th className="py-3 px-4 text-right">Change</th>
                  <th className="py-3 px-4 text-right">New Stock</th>
                  <th className="py-3 px-4">Performed By</th>
                  <th className="py-3 px-4">Reference &amp; Reason</th>
                  <th className="py-3 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginatedLogs.map((m) => {
                  const meta = ACTION_BADGE_MAP[m.type] || {
                    label: m.type,
                    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                    category: m.type,
                  };
                  const prodMeta = productLookup.get(m.productId);
                  const staffMeta = staffLookup.get(m.createdBy);
                  const unitLabel = prodMeta?.unit ? ` ${prodMeta.unit}` : '';
                  const refLabel = resolveReferenceLabel(m);

                  return (
                    <tr
                      key={m.id}
                      onClick={() => setDetailEntry(m)}
                      className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 text-xs font-mono text-slate-600 whitespace-nowrap">
                        {formatDateTime(m.createdAt, tz)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900 text-xs sm:text-sm truncate max-w-[200px]">
                          {m.productName}
                        </p>
                        {prodMeta?.barcode && (
                          <p className="text-[11px] font-mono text-slate-400">{prodMeta.barcode}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                        {m.previousStock}
                        {unitLabel}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold whitespace-nowrap ${
                          m.quantityChange > 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}
                        {unitLabel}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {m.newStock}
                        {unitLabel}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="text-xs font-medium text-slate-800">{m.actorName}</p>
                        <p className="text-[11px] text-slate-400 font-mono">
                          {staffMeta
                            ? `${staffMeta.role} · ${staffMeta.email}`
                            : `UID: ${m.createdBy.slice(0, 8)}…`}
                        </p>
                      </td>
                      <td className="py-3 px-4 max-w-[260px]">
                        <p className="text-[11px] font-mono font-medium text-slate-700 truncate">
                          {refLabel}
                        </p>
                        <p className="text-xs text-slate-500 truncate">{m.reason}</p>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDetailEntry(m);
                          }}
                          className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                          title="Inspect audit log entry"
                          aria-label="Inspect audit log entry"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <DataTablePagination
            totalItems={filteredLogs.length}
            page={safePage}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Audit Entry Detail Modal */}
      <Modal
        open={Boolean(detailEntry)}
        onClose={() => setDetailEntry(null)}
        title="Stock Audit Entry"
        subtitle={detailEntry ? `Log ID: ${detailEntry.id}` : undefined}
        maxWidthClass="max-w-lg"
      >
        {detailEntry && (() => {
          const meta = ACTION_BADGE_MAP[detailEntry.type] || {
            label: detailEntry.type,
            badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
            category: detailEntry.type,
          };
          const prodMeta = productLookup.get(detailEntry.productId);
          const staffMeta = staffLookup.get(detailEntry.createdBy);
          const unitLabel = prodMeta?.unit ? ` ${prodMeta.unit}` : '';
          const refLabel = resolveReferenceLabel(detailEntry);

          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <span
                  className={`inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-md border ${meta.badgeClass}`}
                >
                  {meta.label}
                </span>
                <span className="text-xs font-mono text-slate-600">
                  {formatDateTime(detailEntry.createdAt, tz)} ({tz})
                </span>
              </div>

              {/* Product & Stock Transition Visual */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div>
                  <p className="text-xs text-slate-500">Product</p>
                  <p className="text-sm font-semibold text-slate-900">{detailEntry.productName}</p>
                  {prodMeta && (
                    <p className="text-xs font-mono text-slate-500 mt-0.5">
                      Barcode: {prodMeta.barcode} · Live Catalog Stock: {prodMeta.currentStock}
                      {unitLabel}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-3 items-center gap-2 pt-3 border-t border-slate-200 text-center">
                  <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                    <p className="text-[11px] text-slate-500">Previous Stock</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-700 mt-0.5">
                      {detailEntry.previousStock}
                      {unitLabel}
                    </p>
                  </div>

                  <div className="flex flex-col items-center justify-center">
                    <span
                      className={`text-sm font-bold font-mono tabular-nums ${
                        detailEntry.quantityChange > 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {detailEntry.quantityChange > 0
                        ? `+${detailEntry.quantityChange}`
                        : detailEntry.quantityChange}
                      {unitLabel}
                    </span>
                    <ArrowRight className="w-4 h-4 text-slate-400 mt-0.5" />
                  </div>

                  <div className="bg-white border border-emerald-200 rounded-lg p-2.5">
                    <p className="text-[11px] text-slate-500">Resulting Stock</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                      {detailEntry.newStock}
                      {unitLabel}
                    </p>
                  </div>
                </div>
              </div>

              {/* Actor & Reference Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg border border-slate-200">
                  <p className="text-slate-500 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5" />
                    Performed By
                  </p>
                  <p className="font-semibold text-slate-900 mt-1">{detailEntry.actorName}</p>
                  {staffMeta && (
                    <p className="text-slate-600 capitalize mt-0.5">
                      {staffMeta.role} · {staffMeta.email}
                    </p>
                  )}
                  <p className="font-mono text-[11px] text-slate-400 mt-0.5 break-all">
                    UID: {detailEntry.createdBy}
                  </p>
                </div>

                <div className="p-3 rounded-lg border border-slate-200">
                  <p className="text-slate-500">Reference Context</p>
                  <p className="font-mono font-semibold text-slate-900 mt-1">{refLabel}</p>
                  <p className="text-slate-600 mt-0.5">Category: {meta.category}</p>
                  {detailEntry.referenceId && (
                    <p className="font-mono text-[11px] text-slate-400 mt-0.5 break-all">
                      Ref ID: {detailEntry.referenceId}
                    </p>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 text-xs">
                <p className="text-slate-500">Audit Reason / Note</p>
                <p className="text-slate-800 mt-1 leading-relaxed">{detailEntry.reason}</p>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
