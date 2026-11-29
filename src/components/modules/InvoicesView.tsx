import React, { useMemo, useState } from 'react';
import { CreditCard, Download, FileText, Printer, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import {
  downloadInvoicePdf,
  formatCurrency,
  formatDateTime,
} from '../../lib/format';
import { settleDuePaymentTx } from '../../services/firestoreService';
import type { PaymentMethod, PaymentStatus, Sale } from '../../types';
import { DataTablePagination } from '../ui/DataTablePagination';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';
import { InvoicePreviewModal } from './InvoicePreviewModal';

export function InvoicesView() {
  const { user } = useAuth();
  const { sales, saleItems, settings } = useStoreData();
  const { notify } = useToast();

  const sym = settings.currencySymbol || '৳';
  const tz = settings.timezone || 'Asia/Dhaka';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [settlingSale, setSettlingSale] = useState<Sale | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Cash');
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      const matchStatus = statusFilter === 'all' || s.paymentStatus === statusFilter;
      const matchQ =
        !q ||
        s.invoiceNumber.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.customerPhone.toLowerCase().includes(q);
      return matchStatus && matchQ;
    });
  }, [sales, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const paginated = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  const getItemsForSale = (saleId: string) =>
    saleItems.filter((item) => item.saleId === saleId);

  const handleSettleDue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlingSale || !user) return;
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > settlingSale.dueAmount + 0.001) {
      notify('error', 'Invalid amount', `Enter an amount up to ${settlingSale.dueAmount.toFixed(2)}.`);
      return;
    }

    setSubmitting(true);
    try {
      await settleDuePaymentTx({
        referenceType: 'sale',
        referenceId: settlingSale.id,
        referenceNumber: settlingSale.invoiceNumber,
        partyName: settlingSale.customerName,
        amount,
        paymentMethod: payMethod,
        timezone: tz,
        userId: user.uid,
      });

      notify('success', 'Payment collected', `Updated ${settlingSale.invoiceNumber}.`);
      setSettlingSale(null);
    } catch (err) {
      notify('error', 'Payment failed', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search invoice number or customer..."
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
          <option value="all">All Payment Statuses</option>
          <option value="Paid">Paid</option>
          <option value="Partially Paid">Partially Paid</option>
          <option value="Unpaid">Unpaid</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={sales.length === 0 ? 'No invoices generated yet' : 'No matching invoices'}
          description="Invoices are automatically created whenever a transaction is completed in the Sales / POS terminal."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Invoice No</th>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Payment</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Paid</th>
                  <th className="py-3 px-4 text-right">Due</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginated.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      <span>{s.invoiceNumber}</span>
                      <span
                        className={`block text-[10px] font-sans font-semibold mt-0.5 ${
                          s.orderType === 'online' ? 'text-sky-700' : 'text-emerald-700'
                        }`}
                      >
                        {s.orderType === 'online' ? 'Online Order' : 'POS Counter'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(s.createdAt || s.saleDate, tz)}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{s.customerName}</p>
                      {s.customerPhone && (
                        <p className="text-xs font-mono text-slate-500">{s.customerPhone}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span className="text-slate-700">{s.paymentMethod}</span>
                      <span className="mx-1 text-slate-300">·</span>
                      <span
                        className={
                          s.paymentStatus === 'Paid'
                            ? 'text-emerald-700 font-medium'
                            : s.paymentStatus === 'Partially Paid'
                            ? 'text-amber-700 font-medium'
                            : 'text-red-700 font-medium'
                        }
                      >
                        {s.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {formatCurrency(s.totalAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                      {formatCurrency(s.paidAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-red-600 whitespace-nowrap">
                      {formatCurrency(s.dueAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedSale(s)}
                          className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                          title="View & Print Invoice"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadInvoicePdf(s, getItemsForSale(s.id), settings)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                          title="Download PDF"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        {s.dueAmount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSettlingSale(s);
                              setPayAmount(String(s.dueAmount));
                              setPayMethod('Cash');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            Collect Due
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

      {/* Printable / PDF Preview Modal */}
      <InvoicePreviewModal
        sale={selectedSale}
        items={selectedSale ? getItemsForSale(selectedSale.id) : []}
        settings={settings}
        onClose={() => setSelectedSale(null)}
      />

      {/* Collect Customer Due Modal */}
      <Modal
        open={Boolean(settlingSale)}
        onClose={() => setSettlingSale(null)}
        title={`Collect Due Payment · ${settlingSale?.invoiceNumber || ''}`}
        subtitle={
          settlingSale
            ? `Customer: ${settlingSale.customerName} · Remaining due: ${formatCurrency(
                settlingSale.dueAmount,
                sym
              )}`
            : undefined
        }
      >
        {settlingSale && (
          <form onSubmit={handleSettleDue} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Amount Received ({sym}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={settlingSale.dueAmount}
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
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Cash">Cash</option>
                <option value="Mobile Banking">Mobile Banking</option>
                <option value="Card">Card</option>
              </select>
            </div>
            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSettlingSale(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                {submitting ? 'Saving...' : 'Record Payment'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
