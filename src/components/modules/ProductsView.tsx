import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Edit2,
  Eye,
  History,
  Package,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import {
  deleteProductDoc,
  saveProductDoc,
  uploadImageFile,
} from '../../services/firestoreService';
import { formatCurrency, formatDateTime, sanitizeImageUrl } from '../../lib/format';
import type { Product, ProductUnit } from '../../types';
import { DataTablePagination } from '../ui/DataTablePagination';
import { EmptyState } from '../ui/EmptyState';
import { ImageWithFallback } from '../ui/ImageWithFallback';
import { Modal } from '../ui/Modal';

const UNITS: ProductUnit[] = ['pcs', 'kg', 'g', 'ltr', 'ml', 'pack', 'box', 'dozen'];

interface ProductFormState {
  name: string;
  barcode: string;
  categoryId: string;
  description: string;
  purchasePrice: string;
  sellingPrice: string;
  discountPercent: string;
  isFeatured: boolean;
  stock: string;
  minStock: string;
  unit: ProductUnit;
  imageUrl: string;
}

const EMPTY_FORM: ProductFormState = {
  name: '',
  barcode: '',
  categoryId: '',
  description: '',
  purchasePrice: '',
  sellingPrice: '',
  discountPercent: '0',
  isFeatured: false,
  stock: '0',
  minStock: '5',
  unit: 'pcs',
  imageUrl: '',
};

interface ProductsViewProps {
  quickAddTrigger?: number;
}

export function ProductsView({ quickAddTrigger = 0 }: ProductsViewProps) {
  const { user, profile } = useAuth();
  const { products, categories, inventoryMovements, settings } = useStoreData();
  const { notify, confirm } = useToast();

  const sym = settings.currencySymbol || '৳';
  const tz = settings.timezone || 'Asia/Dhaka';

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'name' | 'price_asc' | 'price_desc' | 'stock_asc'>('name');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [stockAuditNote, setStockAuditNote] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);

  const viewingProductLogs = useMemo(() => {
    if (!viewingProduct) return [];
    return inventoryMovements
      .filter((m) => m.productId === viewingProduct.id)
      .slice(0, 8);
  }, [inventoryMovements, viewingProduct]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    let list = products.filter((p) => {
      const matchesCat = categoryFilter === 'all' || p.categoryId === categoryFilter;
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });

    list = [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.sellingPrice - b.sellingPrice;
      if (sortBy === 'price_desc') return b.sellingPrice - a.sellingPrice;
      if (sortBy === 'stock_asc') return a.stock - b.stock;
      return a.name.localeCompare(b.name);
    });

    return list;
  }, [products, searchTerm, categoryFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const paginated = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  const openAddModal = useCallback(() => {
    if (categories.length === 0) {
      notify('warning', 'Create a category first', 'Products must belong to a category before they can be added.');
      return;
    }
    setEditingProduct(null);
    setStockAuditNote('');
    setForm({
      ...EMPTY_FORM,
      categoryId: categories[0]?.id || '',
      barcode: String(Math.floor(8901000000 + Math.random() * 8999999)),
    });
    setModalOpen(true);
  }, [categories, notify]);

  const lastQuickTriggerRef = useRef(0);
  useEffect(() => {
    if (quickAddTrigger > 0 && quickAddTrigger !== lastQuickTriggerRef.current) {
      lastQuickTriggerRef.current = quickAddTrigger;
      openAddModal();
    }
  }, [quickAddTrigger, openAddModal]);

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setStockAuditNote('');
    setForm({
      name: product.name,
      barcode: product.barcode,
      categoryId: product.categoryId,
      description: product.description,
      purchasePrice: String(product.purchasePrice),
      sellingPrice: String(product.sellingPrice),
      discountPercent: String(product.discountPercent ?? 0),
      isFeatured: Boolean(product.isFeatured),
      stock: String(product.stock),
      minStock: String(product.minStock),
      unit: product.unit,
      imageUrl: product.imageUrl,
    });
    setModalOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const url = await uploadImageFile(file, 'products');
      setForm((prev) => ({ ...prev, imageUrl: url }));
      notify('success', 'Image uploaded', 'Product photo saved to Firebase Storage.');
    } catch (err) {
      notify('error', 'Image upload failed', extractErrorMessage(err));
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const name = form.name.trim();
    const barcode = form.barcode.trim();
    const purchasePrice = Number(form.purchasePrice);
    const sellingPrice = Number(form.sellingPrice);
    const stock = Number(form.stock);
    const minStock = Number(form.minStock);
    const category = categories.find((c) => c.id === form.categoryId);

    if (!name || name.length > 120) {
      notify('error', 'Invalid product name', 'Name must be between 1 and 120 characters.');
      return;
    }
    if (!barcode || barcode.length > 64) {
      notify('error', 'Invalid barcode', 'Barcode is required (max 64 characters).');
      return;
    }
    if (!category) {
      notify('error', 'Category required', 'Please select a valid category.');
      return;
    }
    if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
      notify('error', 'Invalid purchase price', 'Purchase price must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      notify('error', 'Invalid selling price', 'Selling price must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(stock) || stock < 0) {
      notify('error', 'Invalid stock', 'Stock cannot be negative.');
      return;
    }
    if (!Number.isFinite(minStock) || minStock < 0) {
      notify('error', 'Invalid minimum stock', 'Minimum stock cannot be negative.');
      return;
    }

    const duplicateBarcode = products.find(
      (p) => p.barcode.toLowerCase() === barcode.toLowerCase() && p.id !== editingProduct?.id
    );
    if (duplicateBarcode) {
      notify('error', 'Duplicate barcode', `Barcode ${barcode} is already assigned to "${duplicateBarcode.name}".`);
      return;
    }

    const cleanImageUrl = sanitizeImageUrl(form.imageUrl);
    if (form.imageUrl.trim() && !cleanImageUrl) {
      notify('error', 'Invalid image URL', 'Image URL must start with https://, http://, or /assets/.');
      return;
    }

    const discountPercent = Number(form.discountPercent || 0);
    if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 90) {
      notify('error', 'Invalid discount', 'Discount percentage must be between 0 and 90.');
      return;
    }

    setSaving(true);
    try {
      await saveProductDoc({
        id: editingProduct?.id,
        name,
        barcode,
        categoryId: category.id,
        categoryName: category.name,
        description: form.description,
        purchasePrice,
        sellingPrice,
        discountPercent,
        isFeatured: form.isFeatured,
        stock,
        minStock,
        unit: form.unit,
        imageUrl: cleanImageUrl,
        userId: user.uid,
        actorName: profile?.displayName || user.email || 'Staff',
        stockAdjustmentReason: stockAuditNote,
      });
      notify(
        'success',
        editingProduct ? 'Product updated' : 'Product created',
        editingProduct ? `${name} has been saved.` : `${name} added to catalog.`
      );
      setModalOpen(false);
    } catch (err) {
      notify('error', 'Save failed', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (product: Product) => {
    const ok = await confirm({
      title: 'Delete Product',
      message: `Are you sure you want to delete "${product.name}"? This removes it from active POS lookup.`,
      confirmLabel: 'Delete Product',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      await deleteProductDoc(product.id);
      notify('success', 'Product deleted', `${product.name} removed.`);
    } catch (err) {
      notify('error', 'Delete failed', extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      {/* Action & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Search by product name or barcode..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            aria-label="Filter by category"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            aria-label="Sort products"
          >
            <option value="name">Sort: Name (A–Z)</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="stock_asc">Stock: Lowest First</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Product
        </button>
      </div>

      {/* Product Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={Package}
          title={products.length === 0 ? 'No products in catalog' : 'No matching products'}
          description={
            products.length === 0
              ? 'Add your first grocery product with barcode, cost price, and stock threshold.'
              : 'Try adjusting your search query or category filter.'
          }
          actionLabel={products.length === 0 ? 'Add Product' : undefined}
          onAction={products.length === 0 ? openAddModal : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Barcode</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Purchase</th>
                  <th className="py-3 px-4 text-right">Selling</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginated.map((p) => {
                  const isOut = p.stock <= 0;
                  const isLow = !isOut && p.stock <= p.minStock;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <ImageWithFallback src={p.imageUrl} alt={p.name} />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate max-w-[220px]">
                              {p.name}
                            </p>
                            <p className="text-xs text-slate-500 truncate max-w-[220px]">
                              Unit: {p.unit}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {p.barcode}
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {p.categoryName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatCurrency(p.purchasePrice, sym)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        <span>{formatCurrency(p.sellingPrice, sym)}</span>
                        {(p.discountPercent || 0) > 0 && (
                          <span className="block text-[11px] text-emerald-700 font-semibold">
                            -{p.discountPercent}% store offer
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {p.stock} {p.unit}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        {isOut ? (
                          <span className="text-red-700">Out of Stock</span>
                        ) : isLow ? (
                          <span className="text-amber-700">Low Stock</span>
                        ) : (
                          <span className="text-emerald-700">In Stock</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingProduct(p)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                            title="View details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                            title="Edit product"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Delete product"
                          >
                            <Trash2 className="w-4 h-4" />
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
        title={editingProduct ? 'Edit Product' : 'Add New Product'}
        subtitle="All numeric pricing and stock levels are strictly validated."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Product Name *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Miniket Premium Rice (5 kg)"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Barcode / SKU *
              </label>
              <input
                type="text"
                required
                maxLength={64}
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Category *
              </label>
              <select
                required
                value={form.categoryId}
                onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Purchase Price ({sym}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.purchasePrice}
                onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Selling Price ({sym}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.sellingPrice}
                onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Current Stock *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Min Stock *
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  required
                  value={form.minStock}
                  onChange={(e) => setForm({ ...form, minStock: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Unit *
                </label>
                <select
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value as ProductUnit })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Online Store Discount (%)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="90"
                value={form.discountPercent}
                onChange={(e) => setForm({ ...form, discountPercent: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-800 cursor-pointer w-full">
                <input
                  type="checkbox"
                  checked={form.isFeatured}
                  onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                  className="accent-emerald-700"
                />
                Feature as Best Seller on Storefront
              </label>
            </div>

            {editingProduct &&
              Number.isFinite(Number(form.stock)) &&
              Math.abs(Number(form.stock) - editingProduct.stock) >= 0.0001 && (
                <div className="sm:col-span-2 p-3 rounded-lg bg-amber-50/70 border border-amber-200 space-y-2">
                  <p className="text-xs font-medium text-amber-900">
                    Stock change ({editingProduct.stock} → {Number(form.stock)} {form.unit}) will be
                    automatically recorded in the Stock Audit Log.
                  </p>
                  <input
                    type="text"
                    maxLength={300}
                    value={stockAuditNote}
                    onChange={(e) => setStockAuditNote(e.target.value)}
                    placeholder="Optional audit reason (e.g. Shelf recount, damaged stock correction)..."
                    className="w-full px-3 py-1.5 text-xs bg-white border border-amber-200 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
              )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Product Image (Firebase Storage Upload or URL)
              </label>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <input
                  type="text"
                  maxLength={1000}
                  value={form.imageUrl}
                  onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                  placeholder="https://... or upload an image file"
                  className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
                <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingImage ? 'Uploading...' : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingImage}
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Description
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Optional product notes or packaging details..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingImage}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              {saving ? 'Saving...' : editingProduct ? 'Update Product' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Product Details Modal */}
      <Modal
        open={Boolean(viewingProduct)}
        onClose={() => setViewingProduct(null)}
        title={viewingProduct?.name || 'Product Details'}
        subtitle={viewingProduct ? `Barcode: ${viewingProduct.barcode}` : undefined}
      >
        {viewingProduct && (
          <div className="space-y-4">
            <div className="flex items-start gap-4">
              <ImageWithFallback
                src={viewingProduct.imageUrl}
                alt={viewingProduct.name}
                className="w-24 h-24 rounded-xl object-cover border border-slate-200 shrink-0"
                fallbackClassName="w-24 h-24 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100 shrink-0"
              />
              <div className="space-y-1 text-sm">
                <p className="text-slate-500">
                  Category: <span className="font-medium text-slate-900">{viewingProduct.categoryName}</span>
                </p>
                <p className="text-slate-500">
                  Unit: <span className="font-medium text-slate-900">{viewingProduct.unit}</span>
                </p>
                <p className="text-slate-500">
                  Created: <span className="font-medium text-slate-900">{formatDateTime(viewingProduct.createdAt, tz)}</span>
                </p>
              </div>
            </div>

            {viewingProduct.description && (
              <p className="text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                {viewingProduct.description}
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="p-3 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500">Purchase Price</p>
                <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {formatCurrency(viewingProduct.purchasePrice, sym)}
                </p>
              </div>
              <div className="p-3 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500">Selling Price</p>
                <p className="text-sm font-bold font-mono tabular-nums text-emerald-700 mt-1">
                  {formatCurrency(viewingProduct.sellingPrice, sym)}
                </p>
              </div>
              <div className="p-3 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500">Current Stock</p>
                <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {viewingProduct.stock} {viewingProduct.unit}
                </p>
              </div>
              <div className="p-3 border border-slate-200 rounded-lg">
                <p className="text-xs text-slate-500">Min Alert</p>
                <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {viewingProduct.minStock} {viewingProduct.unit}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-2">
                <History className="w-3.5 h-3.5 text-emerald-700" />
                Recent Stock Audit History
              </div>
              {viewingProductLogs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No stock movements logged for this product yet.
                </p>
              ) : (
                <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {viewingProductLogs.map((m) => (
                    <div
                      key={m.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800 truncate">{m.reason}</p>
                        <p className="text-[11px] text-slate-500">
                          {formatDateTime(m.createdAt, tz)} · {m.actorName} ({m.type.replace('_', ' ')})
                        </p>
                      </div>
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <p
                          className={`font-semibold ${
                            m.quantityChange > 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {m.previousStock} → {m.newStock}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
