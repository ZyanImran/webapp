import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Boxes,
  CheckCircle2,
  History,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import { adjustInventoryTx } from '../../services/firestoreService';
import type { Product } from '../../types';
import { DataTablePagination } from '../ui/DataTablePagination';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';
import { StockAuditLogPanel } from './StockAuditLogPanel';

export function InventoryView() {
  const { user, profile } = useAuth();
  const { products, inventoryMovements } = useStoreData();
  const { notify } = useToast();

  const [tab, setTab] = useState<'stock' | 'low_stock' | 'history'>('stock');
  const [search, setSearch] = useState('');
  const [auditProductId, setAuditProductId] = useState('all');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);
  const [moveType, setMoveType] = useState<'stock_in' | 'stock_out' | 'adjustment'>('stock_in');
  const [qtyInput, setQtyInput] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stock <= p.minStock).length,
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (tab === 'low_stock' && p.stock > p.minStock) return false;
      return (
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    });
  }, [products, search, tab]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const paginatedProducts = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredProducts.slice(start, start + pageSize);
  }, [filteredProducts, safePage]);

  const openAdjustModal = (product: Product, defaultType: 'stock_in' | 'stock_out' | 'adjustment') => {
    setAdjustProduct(product);
    setMoveType(defaultType);
    setQtyInput(defaultType === 'adjustment' ? String(product.stock) : '');
    setReason('');
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustProduct || !user || !profile) return;

    const val = Number(qtyInput);
    if (!Number.isFinite(val) || val < 0) {
      notify('error', 'Invalid quantity', 'Enter a non-negative numeric quantity.');
      return;
    }
    if (moveType !== 'adjustment' && val <= 0) {
      notify('error', 'Invalid quantity', 'Quantity must be greater than 0.');
      return;
    }
    if (!reason.trim()) {
      notify('error', 'Reason required', 'Please enter a short reason for this inventory log.');
      return;
    }

    setSubmitting(true);
    try {
      await adjustInventoryTx({
        product: adjustProduct,
        moveType,
        quantity: val,
        reason,
        actorName: profile.displayName,
        userId: user.uid,
      });

      notify('success', 'Inventory updated', `Stock movement recorded for ${adjustProduct.name}.`);
      setAdjustProduct(null);
    } catch (err) {
      notify('error', 'Inventory update failed', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Tabs & Search Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              setTab('stock');
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'stock'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Stock ({products.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('low_stock');
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'low_stock'
                ? 'bg-white text-amber-800 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Low Stock Alerts ({lowStockCount})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('history');
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'history'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Automated Audit Log ({inventoryMovements.length})
          </button>
        </div>

        {tab !== 'history' && (
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search product or barcode..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>
        )}
      </div>

      {tab === 'history' ? (
        <StockAuditLogPanel
          selectedProductId={auditProductId}
          onSelectProductId={setAuditProductId}
        />
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title={tab === 'low_stock' ? 'No low-stock alerts' : 'No inventory items found'}
          description={
            tab === 'low_stock'
              ? 'Every product is currently stocked above its minimum threshold.'
              : 'Stock adjustments, purchases, and POS sales will automatically appear in the audit log.'
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Current Stock</th>
                  <th className="py-3 px-4 text-right">Min Stock</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Quick Stock Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginatedProducts.map((p) => {
                  const isOut = p.stock <= 0;
                  const isLow = !isOut && p.stock <= p.minStock;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{p.name}</p>
                        <p className="text-xs font-mono text-slate-500">{p.barcode}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {p.categoryName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {p.stock} {p.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {p.minStock} {p.unit}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        {isOut ? (
                          <span className="inline-flex items-center gap-1.5 text-red-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Out of Stock
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1.5 text-amber-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Low Stock
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            In Stock
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openAdjustModal(p, 'stock_in')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                          >
                            <ArrowUpCircle className="w-3.5 h-3.5" />
                            Stock In
                          </button>
                          <button
                            type="button"
                            onClick={() => openAdjustModal(p, 'stock_out')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                          >
                            <ArrowDownCircle className="w-3.5 h-3.5" />
                            Stock Out
                          </button>
                          <button
                            type="button"
                            onClick={() => openAdjustModal(p, 'adjustment')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            Adjust
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAuditProductId(p.id);
                              setTab('history');
                              setPage(1);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                            title="View audit log for this product"
                          >
                            <History className="w-3.5 h-3.5" />
                            Log
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <DataTablePagination
            totalItems={filteredProducts.length}
            page={safePage}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Stock Adjustment Transaction Modal */}
      <Modal
        open={Boolean(adjustProduct)}
        onClose={() => setAdjustProduct(null)}
        title={`Inventory Update · ${adjustProduct?.name || ''}`}
        subtitle={
          adjustProduct
            ? `Current live stock: ${adjustProduct.stock} ${adjustProduct.unit}`
            : undefined
        }
      >
        {adjustProduct && (
          <form onSubmit={handleAdjustSubmit} className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {(['stock_in', 'stock_out', 'adjustment'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setMoveType(t);
                    setQtyInput(t === 'adjustment' ? String(adjustProduct.stock) : '');
                  }}
                  className={`py-2 px-3 text-xs font-medium rounded-lg border transition-colors ${
                    moveType === t
                      ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {t === 'stock_in' ? 'Stock In (+)' : t === 'stock_out' ? 'Stock Out (-)' : 'Set Exact'}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {moveType === 'adjustment'
                  ? `New Total Stock (${adjustProduct.unit}) *`
                  : `Quantity (${adjustProduct.unit}) *`}
              </label>
              <input
                type="number"
                step="0.01"
                min={moveType === 'adjustment' ? '0' : '0.01'}
                required
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reason / Audit Note *
              </label>
              <input
                type="text"
                required
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Damaged units removed / Shelf recount / Extra delivery"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setAdjustProduct(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg"
              >
                {submitting ? 'Updating...' : 'Commit Stock Update'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
