import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Edit2, History, Plus, Search, Trash2, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import { formatCurrency, formatDateOnly, formatDateTime } from '../../lib/format';
import { deleteCustomerDoc, saveCustomerDoc } from '../../services/firestoreService';
import type { Customer } from '../../types';
import { DataTablePagination } from '../ui/DataTablePagination';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';

interface CustomersViewProps {
  quickAddTrigger?: number;
}

export function CustomersView({ quickAddTrigger = 0 }: CustomersViewProps) {
  const { user, profile } = useAuth();
  const { customers, sales, settings } = useStoreData();
  const { notify, confirm } = useToast();

  const sym = settings.currencySymbol || '৳';
  const tz = settings.timezone || 'Asia/Dhaka';
  const canDelete = profile?.role === 'admin' || profile?.role === 'manager';

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter(
      (c) =>
        !q ||
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const paginated = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  const customerSales = useMemo(() => {
    if (!historyCustomer) return [];
    return sales.filter((s) => s.customerId === historyCustomer.id);
  }, [sales, historyCustomer]);

  const openAdd = useCallback(() => {
    setEditing(null);
    setFullName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setModalOpen(true);
  }, []);

  const lastQuickTriggerRef = useRef(0);
  useEffect(() => {
    if (quickAddTrigger > 0 && quickAddTrigger !== lastQuickTriggerRef.current) {
      lastQuickTriggerRef.current = quickAddTrigger;
      openAdd();
    }
  }, [quickAddTrigger, openAdd]);

  const openEdit = (c: Customer) => {
    setEditing(c);
    setFullName(c.fullName);
    setPhone(c.phone);
    setEmail(c.email);
    setAddress(c.address);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!fullName.trim() || fullName.trim().length > 120) {
      notify('error', 'Invalid name', 'Full name is required (max 120 chars).');
      return;
    }
    if (phone.trim().length < 3 || phone.trim().length > 30) {
      notify('error', 'Invalid phone', 'Phone number must be 3–30 characters.');
      return;
    }

    setSaving(true);
    try {
      await saveCustomerDoc({
        id: editing?.id,
        fullName,
        phone,
        email,
        address,
        userId: user.uid,
      });
      notify(
        'success',
        editing ? 'Customer updated' : 'Customer registered',
        editing ? `${fullName.trim()} saved.` : `${fullName.trim()} added.`
      );
      setModalOpen(false);
    } catch (err) {
      notify('error', 'Save failed', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Customer) => {
    const ok = await confirm({
      title: 'Delete Customer',
      message: `Remove "${c.fullName}" from customer records? Historical sales invoices will remain intact.`,
      confirmLabel: 'Delete Customer',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      await deleteCustomerDoc(c.id);
      notify('success', 'Customer deleted', `${c.fullName} removed.`);
    } catch (err) {
      notify('error', 'Delete failed', extractErrorMessage(err));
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
            placeholder="Search by name, phone, or email..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Customer
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title={customers.length === 0 ? 'No customers registered' : 'No matching customers'}
          description="Register loyal customers to track their purchase count, total spending, and invoice history."
          actionLabel={customers.length === 0 ? 'Add Customer' : undefined}
          onAction={customers.length === 0 ? openAdd : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Registered</th>
                  <th className="py-3 px-4 text-right">Orders</th>
                  <th className="py-3 px-4 text-right">Total Spent</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginated.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{c.fullName}</p>
                      <p className="text-xs text-slate-500 truncate max-w-[240px]">
                        {c.address || 'No address'}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-mono text-xs text-slate-800">{c.phone}</p>
                      {c.email && <p className="text-xs text-slate-500">{c.email}</p>}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateOnly(c.createdAt, tz)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {c.totalPurchases || 0}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-700 whitespace-nowrap">
                      {formatCurrency(c.totalSpent || 0, sym)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setHistoryCustomer(c)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                          title="Purchase history"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                          title="Edit customer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(c)}
                            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Delete customer"
                          >
                            <Trash2 className="w-4 h-4" />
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

      {/* Add / Edit Customer Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Customer' : 'Add Customer'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              required
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number *</label>
              <input
                type="text"
                required
                maxLength={30}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+880 17..."
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
            <textarea
              rows={2}
              maxLength={300}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg"
            >
              {saving ? 'Saving...' : editing ? 'Update Customer' : 'Save Customer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Purchase History Modal */}
      <Modal
        open={Boolean(historyCustomer)}
        onClose={() => setHistoryCustomer(null)}
        title={`Purchase History · ${historyCustomer?.fullName || ''}`}
        subtitle={historyCustomer ? `${historyCustomer.phone} · ${customerSales.length} invoice(s)` : undefined}
        maxWidthClass="max-w-2xl"
      >
        {historyCustomer && (
          customerSales.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              No sales invoices recorded for this customer yet.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-3">Invoice</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3 text-right">Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {customerSales.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-900">{s.invoiceNumber}</td>
                      <td className="py-2.5 px-3 text-xs text-slate-500">
                        {formatDateTime(s.createdAt || s.saleDate, tz)}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700">
                        {s.paymentMethod} · {s.paymentStatus}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                        {formatCurrency(s.totalAmount, sym)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-600">
                        {formatCurrency(s.dueAmount, sym)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </Modal>
    </div>
  );
}
