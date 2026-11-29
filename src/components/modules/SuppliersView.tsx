import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Edit2, History, Plus, Search, Trash2, Truck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import { formatCurrency, formatDateOnly } from '../../lib/format';
import { deleteSupplierDoc, saveSupplierDoc } from '../../services/firestoreService';
import type { Supplier } from '../../types';
import { DataTablePagination } from '../ui/DataTablePagination';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';

interface SuppliersViewProps {
  quickAddTrigger?: number;
}

export function SuppliersView({ quickAddTrigger = 0 }: SuppliersViewProps) {
  const { user } = useAuth();
  const { suppliers, purchases, settings } = useStoreData();
  const { notify, confirm } = useToast();

  const sym = settings.currencySymbol || '৳';
  const tz = settings.timezone || 'Asia/Dhaka';

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [historySupplier, setHistorySupplier] = useState<Supplier | null>(null);

  const [supplierName, setSupplierName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter(
      (s) =>
        !q ||
        s.supplierName.toLowerCase().includes(q) ||
        s.companyName.toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const paginated = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  const supplierPurchases = useMemo(() => {
    if (!historySupplier) return [];
    return purchases.filter((p) => p.supplierId === historySupplier.id);
  }, [purchases, historySupplier]);

  const openAdd = useCallback(() => {
    setEditing(null);
    setSupplierName('');
    setCompanyName('');
    setContactPerson('');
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

  const openEdit = (s: Supplier) => {
    setEditing(s);
    setSupplierName(s.supplierName);
    setCompanyName(s.companyName);
    setContactPerson(s.contactPerson);
    setPhone(s.phone);
    setEmail(s.email);
    setAddress(s.address);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!supplierName.trim() || !companyName.trim() || !contactPerson.trim()) {
      notify('error', 'Missing required fields', 'Supplier name, company, and contact person are required.');
      return;
    }
    if (phone.trim().length < 3) {
      notify('error', 'Invalid phone', 'Enter a valid supplier contact number.');
      return;
    }

    setSaving(true);
    try {
      await saveSupplierDoc({
        id: editing?.id,
        supplierName,
        companyName,
        contactPerson,
        phone,
        email,
        address,
        userId: user.uid,
      });
      notify(
        'success',
        editing ? 'Supplier updated' : 'Supplier created',
        editing ? `${supplierName.trim()} saved.` : `${supplierName.trim()} added.`
      );
      setModalOpen(false);
    } catch (err) {
      notify('error', 'Save failed', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (s: Supplier) => {
    const hasOrders = purchases.some((p) => p.supplierId === s.id);
    if (hasOrders) {
      notify(
        'warning',
        'Supplier has purchase orders',
        'Suppliers with historical purchase records cannot be deleted to preserve financial integrity.'
      );
      return;
    }

    const ok = await confirm({
      title: 'Delete Supplier',
      message: `Delete "${s.supplierName}" from your wholesale suppliers list?`,
      confirmLabel: 'Delete Supplier',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      await deleteSupplierDoc(s.id);
      notify('success', 'Supplier deleted', `${s.supplierName} removed.`);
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
            placeholder="Search supplier, company, or contact..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Supplier
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Truck}
          title={suppliers.length === 0 ? 'No suppliers added' : 'No matching suppliers'}
          description="Add wholesale vendors and distributors to record purchase orders and restock inventory."
          actionLabel={suppliers.length === 0 ? 'Add Supplier' : undefined}
          onAction={suppliers.length === 0 ? openAdd : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Supplier / Company</th>
                  <th className="py-3 px-4">Contact Person</th>
                  <th className="py-3 px-4">Phone &amp; Email</th>
                  <th className="py-3 px-4 text-right">Total Supplied</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginated.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{s.supplierName}</p>
                      <p className="text-xs text-slate-500">{s.companyName}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{s.contactPerson}</td>
                    <td className="py-3 px-4">
                      <p className="font-mono text-xs text-slate-800">{s.phone}</p>
                      {s.email && <p className="text-xs text-slate-500">{s.email}</p>}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {formatCurrency(s.totalSupplied || 0, sym)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setHistorySupplier(s)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                          title="Purchase history"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                          title="Edit supplier"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(s)}
                          className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          title="Delete supplier"
                        >
                          <Trash2 className="w-4 h-4" />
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

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Supplier' : 'Add Supplier'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Supplier Name *</label>
              <input
                type="text"
                required
                maxLength={120}
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Company Name *</label>
              <input
                type="text"
                required
                maxLength={120}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Person *</label>
              <input
                type="text"
                required
                maxLength={120}
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone *</label>
              <input
                type="text"
                required
                maxLength={30}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
              <textarea
                rows={2}
                maxLength={300}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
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
              {saving ? 'Saving...' : editing ? 'Update Supplier' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Supplier Purchase History */}
      <Modal
        open={Boolean(historySupplier)}
        onClose={() => setHistorySupplier(null)}
        title={`Purchase History · ${historySupplier?.supplierName || ''}`}
        subtitle={historySupplier ? `${historySupplier.companyName} · ${supplierPurchases.length} order(s)` : undefined}
        maxWidthClass="max-w-2xl"
      >
        {historySupplier && (
          supplierPurchases.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              No purchase orders recorded from this supplier yet.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-3">Order No</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3 text-right">Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {supplierPurchases.map((po) => (
                    <tr key={po.id}>
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-900">{po.purchaseNumber}</td>
                      <td className="py-2.5 px-3 text-xs text-slate-500">
                        {formatDateOnly(po.createdAt || po.purchaseDate, tz)}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700">{po.paymentStatus}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                        {formatCurrency(po.totalAmount, sym)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">
                        {formatCurrency(po.dueAmount, sym)}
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
