import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CreditCard,
  Eye,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import { formatCurrency, formatDateOnly } from '../../lib/format';
import { createPurchaseTx, settleDuePaymentTx } from '../../services/firestoreService';
import type { PaymentMethod, PaymentStatus, Purchase } from '../../types';
import { DataTablePagination } from '../ui/DataTablePagination';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';

interface DraftLine {
  productId: string;
  quantity: number;
  unitCost: number;
}

interface PurchasesViewProps {
  quickAddTrigger?: number;
}

export function PurchasesView({ quickAddTrigger = 0 }: PurchasesViewProps) {
  const { user, profile } = useAuth();
  const { suppliers, products, purchases, purchaseItems, settings } = useStoreData();
  const { notify } = useToast();

  const sym = settings.currencySymbol || '৳';
  const tz = settings.timezone || 'Asia/Dhaka';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Create Purchase Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [discount, setDiscount] = useState('0');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Paid');
  const [initialPayMethod, setInitialPayMethod] = useState<PaymentMethod | 'Bank Transfer'>('Bank Transfer');
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // View Purchase Invoice Modal
  const [viewingPurchase, setViewingPurchase] = useState<Purchase | null>(null);

  // Settle Due Payment Modal
  const [payingPurchase, setPayingPurchase] = useState<Purchase | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod | 'Bank Transfer'>('Cash');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((p) => {
      const matchStatus = statusFilter === 'all' || p.paymentStatus === statusFilter;
      const matchQ =
        !q ||
        p.purchaseNumber.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q);
      return matchStatus && matchQ;
    });
  }, [purchases, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const paginated = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  const subtotal = useMemo(
    () =>
      Number(
        lines
          .reduce((sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.unitCost) || 0), 0)
          .toFixed(2)
      ),
    [lines]
  );
  const rawDiscount = Number(discount);
  const discountNum = Number(
    Math.min(subtotal, Math.max(0, Number.isFinite(rawDiscount) ? rawDiscount : 0)).toFixed(2)
  );
  const totalAmount = Number(Math.max(0, subtotal - discountNum).toFixed(2));

  const openCreateModal = useCallback(() => {
    if (suppliers.length === 0) {
      notify('warning', 'Add a supplier first', 'Create at least one supplier before recording a purchase.');
      return;
    }
    if (products.length === 0) {
      notify('warning', 'Add products first', 'Create products in the catalog before purchasing stock.');
      return;
    }
    setSupplierId(suppliers[0].id);
    setLines([{ productId: products[0].id, quantity: 10, unitCost: products[0].purchasePrice }]);
    setDiscount('0');
    setPaymentStatus('Paid');
    setInitialPayMethod('Bank Transfer');
    setPaidAmountInput('');
    setNotes('');
    setCreateOpen(true);
  }, [suppliers, products, notify]);

  const lastQuickTriggerRef = useRef(0);
  useEffect(() => {
    if (quickAddTrigger > 0 && quickAddTrigger !== lastQuickTriggerRef.current) {
      lastQuickTriggerRef.current = quickAddTrigger;
      openCreateModal();
    }
  }, [quickAddTrigger, openCreateModal]);

  const addLine = () => {
    const p = products[0];
    if (!p) return;
    setLines((prev) => [...prev, { productId: p.id, quantity: 1, unitCost: p.purchasePrice }]);
  };

  const updateLine = (idx: number, patch: Partial<DraftLine>) => {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const next = { ...l, ...patch };
        if (patch.productId) {
          const prod = products.find((p) => p.id === patch.productId);
          if (prod) next.unitCost = prod.purchasePrice;
        }
        return next;
      })
    );
  };

  const removeLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;

    const supplier = suppliers.find((s) => s.id === supplierId);
    if (!supplier) {
      notify('error', 'Supplier required', 'Select a valid supplier.');
      return;
    }
    if (lines.length === 0) {
      notify('error', 'No items added', 'Add at least one product line item.');
      return;
    }

    // Merge duplicate product rows if any
    const mergedMap = new Map<string, { quantity: number; unitCost: number }>();
    for (const l of lines) {
      if (!l.productId || l.quantity <= 0 || l.unitCost < 0) {
        notify('error', 'Invalid line item', 'Quantities must be > 0 and unit costs >= 0.');
        return;
      }
      const prev = mergedMap.get(l.productId);
      if (prev) {
        mergedMap.set(l.productId, {
          quantity: prev.quantity + Number(l.quantity),
          unitCost: Number(l.unitCost),
        });
      } else {
        mergedMap.set(l.productId, {
          quantity: Number(l.quantity),
          unitCost: Number(l.unitCost),
        });
      }
    }

    if (!Number.isFinite(rawDiscount) || rawDiscount < 0 || rawDiscount > subtotal) {
      notify('error', 'Invalid discount', `Discount must be between 0 and ${subtotal.toFixed(2)}.`);
      return;
    }

    let paidAmount = totalAmount;
    if (paymentStatus === 'Unpaid') {
      paidAmount = 0;
    } else if (paymentStatus === 'Partially Paid') {
      if (totalAmount <= 0) {
        notify('error', 'Invalid payment status', 'Use Paid when total purchase amount is 0.');
        return;
      }
      paidAmount = Number(paidAmountInput);
      if (!Number.isFinite(paidAmount) || paidAmount <= 0 || paidAmount >= totalAmount) {
        notify(
          'error',
          'Invalid partial payment',
          'Paid amount for Partially Paid must be greater than 0 and less than total.'
        );
        return;
      }
    }
    const dueAmount = Number(Math.max(0, totalAmount - paidAmount).toFixed(2));
    const items = Array.from(mergedMap.entries()).map(([productId, line]) => ({
      productId,
      quantity: line.quantity,
      unitCost: line.unitCost,
    }));

    setSubmitting(true);
    try {
      const purchaseNumber = await createPurchaseTx({
        supplierId: supplier.id,
        supplierName: supplier.supplierName,
        items,
        subtotal,
        discount: discountNum,
        totalAmount,
        paidAmount,
        dueAmount,
        paymentStatus,
        paymentMethod: initialPayMethod,
        notes,
        timezone: tz,
        actorName: profile.displayName,
        userId: user.uid,
      });

      notify('success', 'Purchase recorded', `${purchaseNumber} confirmed and stock updated.`);
      setCreateOpen(false);
    } catch (err) {
      notify('error', 'Purchase failed', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettlePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingPurchase || !user) return;

    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > payingPurchase.dueAmount + 0.001) {
      notify('error', 'Invalid amount', `Enter an amount between 0.01 and ${payingPurchase.dueAmount.toFixed(2)}.`);
      return;
    }

    setSubmitting(true);
    try {
      await settleDuePaymentTx({
        referenceType: 'purchase',
        referenceId: payingPurchase.id,
        referenceNumber: payingPurchase.purchaseNumber,
        partyName: payingPurchase.supplierName,
        amount,
        paymentMethod: payMethod,
        timezone: tz,
        userId: user.uid,
      });

      notify('success', 'Payment recorded', `Settled ${formatCurrency(amount, sym)} on ${payingPurchase.purchaseNumber}.`);
      setPayingPurchase(null);
    } catch (err) {
      notify('error', 'Payment failed', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const viewingItems = useMemo(() => {
    if (!viewingPurchase) return [];
    return purchaseItems.filter((i) => i.purchaseId === viewingPurchase.id);
  }, [purchaseItems, viewingPurchase]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search PO number or supplier..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as typeof statusFilter);
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="all">All Statuses</option>
            <option value="Paid">Paid</option>
            <option value="Partially Paid">Partially Paid</option>
            <option value="Unpaid">Unpaid</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Purchase Order
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title={purchases.length === 0 ? 'No purchase orders recorded' : 'No matching purchases'}
          description="Create supplier purchase orders to receive inventory stock and track vendor payables."
          actionLabel={purchases.length === 0 ? 'New Purchase Order' : undefined}
          onAction={purchases.length === 0 ? openCreateModal : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Order No</th>
                  <th className="py-3 px-4">Supplier</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Paid</th>
                  <th className="py-3 px-4 text-right">Due</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginated.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-slate-900 whitespace-nowrap">
                      {po.purchaseNumber}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800">{po.supplierName}</td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateOnly(po.createdAt || po.purchaseDate, tz)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {formatCurrency(po.totalAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                      {formatCurrency(po.paidAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-red-600 whitespace-nowrap">
                      {formatCurrency(po.dueAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          po.paymentStatus === 'Paid'
                            ? 'text-emerald-700'
                            : po.paymentStatus === 'Partially Paid'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }
                      >
                        {po.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingPurchase(po)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                          title="View purchase invoice"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {po.dueAmount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayingPurchase(po);
                              setPayAmount(String(po.dueAmount));
                              setPayMethod('Cash');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            Pay Due
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DataTablePagination
            totalItems={filtered.length}
            page={safePage}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Create Purchase Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Supplier Purchase Order"
        subtitle="Confirming automatically increments inventory stock in Firestore."
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleCreatePurchase} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Supplier *</label>
              <select
                required
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.supplierName} ({s.companyName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Status *</label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Paid">Paid</option>
                <option value="Partially Paid">Partially Paid</option>
                <option value="Unpaid">Unpaid</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-slate-700">Purchase Line Items</label>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Product Line
              </button>
            </div>

            <div className="space-y-2.5 border border-slate-200 rounded-lg p-3 bg-slate-50/50">
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-12 sm:col-span-5">
                    <select
                      value={line.productId}
                      onChange={(e) => updateLine(idx, { productId: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={line.quantity}
                      onChange={(e) => updateLine(idx, { quantity: Number(e.target.value) })}
                      placeholder="Qty"
                      className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={line.unitCost}
                      onChange={(e) => updateLine(idx, { unitCost: Number(e.target.value) })}
                      placeholder="Cost"
                      className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-2 text-right font-mono text-xs font-medium text-slate-800 tabular-nums">
                    {formatCurrency((line.quantity || 0) * (line.unitCost || 0), sym)}
                  </div>
                  <div className="col-span-1 text-right">
                    <button
                      type="button"
                      disabled={lines.length <= 1}
                      onClick={() => removeLine(idx)}
                      className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                      title="Remove line"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Discount ({sym})
              </label>
              <input
                type="number"
                min="0"
                max={subtotal}
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>

            {paymentStatus !== 'Unpaid' ? (
              <div className="grid grid-cols-1 gap-2">
                {paymentStatus === 'Partially Paid' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Paid Now ({sym}) *
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      max={totalAmount}
                      step="0.01"
                      required
                      value={paidAmountInput}
                      onChange={(e) => setPaidAmountInput(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={initialPayMethod}
                    onChange={(e) => setInitialPayMethod(e.target.value as typeof initialPayMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash">Cash</option>
                    <option value="Mobile Banking">Mobile Banking</option>
                    <option value="Card">Card</option>
                  </select>
                </div>
              </div>
            ) : (
              <div />
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-right">
              <p className="text-xs text-slate-500">
                Subtotal: <span className="font-mono">{formatCurrency(subtotal, sym)}</span>
              </p>
              <p className="text-sm font-bold text-slate-900 font-mono mt-0.5">
                Total: {formatCurrency(totalAmount, sym)}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional delivery or invoice reference..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg"
            >
              {submitting ? 'Confirming...' : 'Confirm Purchase & Receive Stock'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Purchase Invoice Modal */}
      <Modal
        open={Boolean(viewingPurchase)}
        onClose={() => setViewingPurchase(null)}
        title={`Purchase Invoice · ${viewingPurchase?.purchaseNumber || ''}`}
        subtitle={viewingPurchase ? `Supplier: ${viewingPurchase.supplierName}` : undefined}
        maxWidthClass="max-w-2xl"
      >
        {viewingPurchase && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-slate-500">Order Date</p>
                <p className="font-medium text-slate-900 mt-1">{viewingPurchase.purchaseDate}</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-slate-500">Total</p>
                <p className="font-mono font-bold text-slate-900 mt-1">
                  {formatCurrency(viewingPurchase.totalAmount, sym)}
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-slate-500">Paid</p>
                <p className="font-mono font-bold text-emerald-700 mt-1">
                  {formatCurrency(viewingPurchase.paidAmount, sym)}
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-slate-500">Due</p>
                <p className="font-mono font-bold text-red-600 mt-1">
                  {formatCurrency(viewingPurchase.dueAmount, sym)}
                </p>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2 px-3">Product</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Unit Cost</th>
                    <th className="py-2 px-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {viewingItems.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2 px-3 font-medium text-slate-900">{it.productName}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{it.quantity}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatCurrency(it.unitCost, sym)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">
                        {formatCurrency(it.lineTotal, sym)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {viewingPurchase.notes && (
              <p className="text-xs text-slate-600">Notes: {viewingPurchase.notes}</p>
            )}
          </div>
        )}
      </Modal>

      {/* Settle Supplier Due Payment */}
      <Modal
        open={Boolean(payingPurchase)}
        onClose={() => setPayingPurchase(null)}
        title={`Record Supplier Payment · ${payingPurchase?.purchaseNumber || ''}`}
        subtitle={
          payingPurchase
            ? `Remaining due: ${formatCurrency(payingPurchase.dueAmount, sym)}`
            : undefined
        }
      >
        {payingPurchase && (
          <form onSubmit={handleSettlePayment} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Amount ({sym}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={payingPurchase.dueAmount}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Method *
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Cash">Cash</option>
                <option value="Mobile Banking">Mobile Banking</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>
            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setPayingPurchase(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg"
              >
                {submitting ? 'Processing...' : 'Record Payment'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
