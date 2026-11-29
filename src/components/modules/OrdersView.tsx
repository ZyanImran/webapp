import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  MapPin,
  PackageCheck,
  Phone,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import {
  downloadOrderInvoicePdf,
  formatCurrency,
  formatDateTime,
} from '../../lib/format';
import { updateOnlineOrderStatusTx } from '../../services/firestoreService';
import type { Order, OrderStatus, Sale } from '../../types';
import { DataTablePagination } from '../ui/DataTablePagination';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';
import { InvoicePreviewModal } from './InvoicePreviewModal';

const STATUS_BADGE: Record<OrderStatus, string> = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Confirmed: 'bg-sky-50 text-sky-800 border-sky-200',
  Packed: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  'Out for Delivery': 'bg-purple-50 text-purple-800 border-purple-200',
  Delivered: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Cancelled: 'bg-red-50 text-red-700 border-red-200',
};

export function OrdersView() {
  const { user, profile } = useAuth();
  const { orders, orderItems, customers, sales, saleItems, settings } = useStoreData();
  const { notify, confirm } = useToast();

  const sym = settings.currencySymbol || '৳';
  const tz = settings.timezone || 'Asia/Dhaka';
  const isAdmin = profile?.role === 'admin';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [previewSale, setPreviewSale] = useState<Sale | null>(null);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const metrics = useMemo(() => {
    const pending = orders.filter((o) => o.status === 'Pending').length;
    const active = orders.filter((o) =>
      ['Confirmed', 'Packed', 'Out for Delivery'].includes(o.status)
    ).length;
    const delivered = orders.filter((o) => o.status === 'Delivered').length;
    const revenue = orders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    return { pending, active, delivered, revenue };
  }, [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      const matchStatus = statusFilter === 'all' || o.status === statusFilter;
      const matchQ =
        !q ||
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        o.deliveryAddress.toLowerCase().includes(q);
      return matchStatus && matchQ;
    });
  }, [orders, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  const getItemsForOrder = (orderId: string) =>
    orderItems.filter((it) => it.orderId === orderId);

  const handleTransition = async (order: Order, nextStatus: OrderStatus) => {
    if (!user || !profile) return;
    if (nextStatus === 'Cancelled') {
      const ok = await confirm({
        title: 'Cancel Online Order',
        message: order.stockDeducted
          ? `Cancel ${order.orderNumber} and restore deducted items back to inventory?`
          : `Cancel pending order ${order.orderNumber}?`,
        confirmLabel: 'Cancel Order',
        variant: 'danger',
      });
      if (!ok) return;
    }

    const items = getItemsForOrder(order.id);
    if (items.length === 0) {
      notify('error', 'Order items missing', 'Order line items have not loaded yet.');
      return;
    }

    const normalizedPhone = order.customerPhone.replace(/\s+/g, '');
    const matchingCustomer = customers.find(
      (c) => c.phone.replace(/\s+/g, '') === normalizedPhone
    );

    setUpdatingId(order.id);
    try {
      await updateOnlineOrderStatusTx({
        order,
        items,
        nextStatus,
        matchingCustomer,
        timezone: tz,
        actorName: profile.displayName || user.email || 'Staff',
        userId: user.uid,
      });
      notify(
        'success',
        `Order ${nextStatus}`,
        nextStatus === 'Confirmed' && !order.stockDeducted
          ? `${order.orderNumber} confirmed, stock deducted, and invoice created.`
          : `${order.orderNumber} updated to ${nextStatus}.`
      );
    } catch (err) {
      notify('error', 'Order update failed', extractErrorMessage(err));
    } finally {
      setUpdatingId(null);
    }
  };

  const renderPrimaryActions = (order: Order) => {
    const busy = updatingId === order.id;
    const isTerminal = !isAdmin && (order.status === 'Delivered' || order.status === 'Cancelled');
    if (isTerminal) return null;

    return (
      <div className="flex flex-wrap items-center gap-2">
        {order.status === 'Pending' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleTransition(order, 'Confirmed')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#087A45] hover:bg-[#075B35] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Confirm &amp; Deduct Stock
          </button>
        )}
        {order.status === 'Confirmed' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleTransition(order, 'Packed')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <PackageCheck className="w-3.5 h-3.5" />
            Mark Packed
          </button>
        )}
        {order.status === 'Packed' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleTransition(order, 'Out for Delivery')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <Truck className="w-3.5 h-3.5" />
            Out for Delivery
          </button>
        )}
        {order.status === 'Out for Delivery' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleTransition(order, 'Delivered')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#087A45] hover:bg-[#075B35] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Mark Delivered (COD Paid)
          </button>
        )}
        {order.status !== 'Delivered' && order.status !== 'Cancelled' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleTransition(order, 'Cancelled')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <XCircle className="w-3.5 h-3.5" />
            Cancel
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Pending Confirmation</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {metrics.pending}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">In Fulfillment</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-sky-700 mt-1">
            {metrics.active}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Delivered Orders</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {metrics.delivered}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Active Online Value</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatCurrency(metrics.revenue, sym)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search order #, customer name, phone, or address..."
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
          <option value="all">All Order Statuses</option>
          <option value="Pending">Pending</option>
          <option value="Confirmed">Confirmed</option>
          <option value="Packed">Packed</option>
          <option value="Out for Delivery">Out for Delivery</option>
          <option value="Delivered">Delivered</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={orders.length === 0 ? 'No online orders yet' : 'No matching online orders'}
          description="Online orders placed from the customer storefront will appear here in real time for confirmation, stock deduction, and delivery dispatch."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Order No</th>
                  <th className="py-3 px-4">Customer &amp; Delivery</th>
                  <th className="py-3 px-4">Items</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Stock / Payment</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginated.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-mono text-xs font-bold text-slate-900">
                        {order.orderNumber}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {formatDateTime(order.createdAt, tz)}
                      </p>
                    </td>
                    <td className="py-3 px-4 max-w-[240px]">
                      <p className="font-medium text-slate-900 truncate">{order.customerName}</p>
                      <p className="text-xs font-mono text-slate-500">{order.customerPhone}</p>
                      <p className="text-[11px] text-slate-500 truncate">{order.deliveryAddress}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {order.itemCount} item(s)
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatCurrency(order.totalAmount, sym)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium border ${STATUS_BADGE[order.status]}`}
                      >
                        {order.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <p
                        className={
                          order.stockDeducted
                            ? 'text-emerald-700 font-medium'
                            : 'text-slate-500'
                        }
                      >
                        {order.stockDeducted ? 'Stock deducted' : 'Stock pending'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        COD · {order.paymentStatus}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {order.status === 'Pending' && (
                          <button
                            type="button"
                            disabled={updatingId === order.id}
                            onClick={() => void handleTransition(order, 'Confirmed')}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-[#087A45] hover:bg-[#075B35] rounded-lg transition-colors"
                          >
                            Confirm
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedOrderId(order.id)}
                          className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                          title="Manage order"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadOrderInvoicePdf(order, getItemsForOrder(order.id), settings)
                          }
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                          title="Download Order Receipt PDF"
                        >
                          <Download className="w-4 h-4" />
                        </button>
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

      {/* Order Fulfillment Detail Modal */}
      <Modal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrderId(null)}
        title={selectedOrder ? `Online Order · ${selectedOrder.orderNumber}` : 'Order Details'}
        subtitle={
          selectedOrder
            ? `Placed ${formatDateTime(selectedOrder.createdAt, tz)} · ${selectedOrder.paymentMethod} (${selectedOrder.paymentStatus})`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedOrder && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
              <div className="space-y-1">
                <p className="font-semibold text-slate-500">Customer</p>
                <p className="text-sm font-bold text-slate-900">{selectedOrder.customerName}</p>
                <p className="flex items-center gap-1.5 font-mono text-slate-700">
                  <Phone className="w-3.5 h-3.5 text-emerald-700" />
                  {selectedOrder.customerPhone}
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-slate-500">Delivery Address</p>
                <p className="flex items-start gap-1.5 text-slate-800">
                  <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{selectedOrder.deliveryAddress}</span>
                </p>
                {selectedOrder.deliveryInstructions && (
                  <p className="text-slate-500 italic">
                    Note: {selectedOrder.deliveryInstructions}
                  </p>
                )}
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Unit Price</th>
                    <th className="py-2.5 px-3 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {getItemsForOrder(selectedOrder.id).map((it) => (
                    <tr key={it.id}>
                      <td className="py-2.5 px-3 font-medium text-slate-900">{it.productName}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {it.quantity} {it.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatCurrency(it.sellingPrice, sym)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                        {formatCurrency(it.lineTotal, sym)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2 border-t border-slate-200">
              <div className="text-xs text-slate-600 space-y-1 font-mono tabular-nums">
                <p>Subtotal: {formatCurrency(selectedOrder.subtotal, sym)}</p>
                {selectedOrder.discount > 0 && (
                  <p className="text-emerald-700">
                    Discounts: - {formatCurrency(selectedOrder.discount, sym)}
                  </p>
                )}
                <p>
                  {settings.taxLabel || 'VAT'}: {formatCurrency(selectedOrder.taxAmount, sym)} · Delivery:{' '}
                  {selectedOrder.deliveryFee === 0
                    ? 'Free'
                    : formatCurrency(selectedOrder.deliveryFee, sym)}
                </p>
                <p className="text-sm font-bold text-slate-900">
                  Total Payable: {formatCurrency(selectedOrder.totalAmount, sym)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedOrder.linkedSaleId && (
                  <button
                    type="button"
                    onClick={() => {
                      const sale = sales.find((s) => s.id === selectedOrder.linkedSaleId) || null;
                      if (sale) setPreviewSale(sale);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    View Invoice
                  </button>
                )}
                {renderPrimaryActions(selectedOrder)}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <InvoicePreviewModal
        sale={previewSale}
        items={previewSale ? saleItems.filter((it) => it.saleId === previewSale.id) : []}
        settings={settings}
        onClose={() => setPreviewSale(null)}
      />
    </div>
  );
}
