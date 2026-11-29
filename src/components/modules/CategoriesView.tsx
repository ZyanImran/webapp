import React, { useMemo, useState } from 'react';
import { Edit2, FolderTree, Plus, Search, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import { sanitizeImageUrl } from '../../lib/format';
import {
  deleteCategoryDoc,
  reassignProductsAndDeleteCategory,
  saveCategoryDoc,
  uploadImageFile,
} from '../../services/firestoreService';
import type { Category } from '../../types';
import { EmptyState } from '../ui/EmptyState';
import { ImageWithFallback } from '../ui/ImageWithFallback';
import { Modal } from '../ui/Modal';

export function CategoriesView() {
  const { user } = useAuth();
  const { categories, products } = useStoreData();
  const { notify, confirm } = useToast();

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Reassignment modal when attempting to delete a category with assigned products
  const [reassignTarget, setReassignTarget] = useState<Category | null>(null);
  const [newCategoryId, setNewCategoryId] = useState('');

  const productCountByCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      map.set(p.categoryId, (map.get(p.categoryId) || 0) + 1);
    }
    return map;
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
    );
  }, [categories, search]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setImageUrl('');
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setDescription(cat.description);
    setImageUrl(cat.imageUrl);
    setModalOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadImageFile(file, 'categories');
      setImageUrl(url);
      notify('success', 'Image uploaded', 'Category photo saved to Firebase Storage.');
    } catch (err) {
      notify('error', 'Upload failed', extractErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanName = name.trim();
    if (!cleanName || cleanName.length > 80) {
      notify('error', 'Invalid name', 'Category name must be between 1 and 80 characters.');
      return;
    }

    const dup = categories.find(
      (c) => c.name.toLowerCase() === cleanName.toLowerCase() && c.id !== editing?.id
    );
    if (dup) {
      notify('error', 'Duplicate category', `Category "${cleanName}" already exists.`);
      return;
    }

    const cleanImageUrl = sanitizeImageUrl(imageUrl);
    if (imageUrl.trim() && !cleanImageUrl) {
      notify('error', 'Invalid image URL', 'Image URL must start with https://, http://, or /assets/.');
      return;
    }

    setSaving(true);
    try {
      const linkedProducts = editing
        ? products.filter((p) => p.categoryId === editing.id && p.categoryName !== cleanName)
        : [];
      await saveCategoryDoc({
        id: editing?.id,
        name: cleanName,
        description,
        imageUrl: cleanImageUrl,
        userId: user.uid,
        linkedProducts,
      });
      notify(
        'success',
        editing ? 'Category updated' : 'Category created',
        editing ? `${cleanName} saved.` : `${cleanName} added.`
      );
      setModalOpen(false);
    } catch (err) {
      notify('error', 'Save failed', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cat: Category) => {
    const linkedCount = productCountByCat.get(cat.id) || 0;
    if (linkedCount > 0) {
      const otherCats = categories.filter((c) => c.id !== cat.id);
      if (otherCats.length === 0) {
        notify(
          'error',
          'Cannot delete category',
          `${linkedCount} product(s) are assigned to "${cat.name}". Create another category to reassign them first.`
        );
        return;
      }
      setReassignTarget(cat);
      setNewCategoryId(otherCats[0].id);
      return;
    }

    const ok = await confirm({
      title: 'Delete Category',
      message: `Are you sure you want to delete "${cat.name}"?`,
      confirmLabel: 'Delete Category',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      await deleteCategoryDoc(cat.id);
      notify('success', 'Category deleted', `${cat.name} removed.`);
    } catch (err) {
      notify('error', 'Delete failed', extractErrorMessage(err));
    }
  };

  const handleReassignAndDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignTarget || !newCategoryId) return;
    const targetCat = categories.find((c) => c.id === newCategoryId);
    if (!targetCat) return;

    setSaving(true);
    try {
      const linked = products.filter((p) => p.categoryId === reassignTarget.id);
      await reassignProductsAndDeleteCategory({
        oldCategoryId: reassignTarget.id,
        newCategoryId: targetCat.id,
        newCategoryName: targetCat.name,
        linkedProducts: linked,
      });
      notify(
        'success',
        'Reassigned & deleted',
        `Moved ${linked.length} product(s) to "${targetCat.name}" and deleted "${reassignTarget.name}".`
      );
      setReassignTarget(null);
    } catch (err) {
      notify('error', 'Reassignment failed', extractErrorMessage(err));
    } finally {
      setSaving(false);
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
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search categories..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          />
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Category
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={FolderTree}
          title={categories.length === 0 ? 'No categories defined' : 'No matching categories'}
          description="Organize your grocery catalog into clear aisles like Produce, Dairy, Rice & Lentils, and Beverages."
          actionLabel={categories.length === 0 ? 'Add Category' : undefined}
          onAction={categories.length === 0 ? openAdd : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((cat) => {
            const count = productCountByCat.get(cat.id) || 0;
            return (
              <div
                key={cat.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  <ImageWithFallback
                    src={cat.imageUrl}
                    alt={cat.name}
                    className="w-14 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
                    fallbackClassName="w-14 h-14 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-semibold text-slate-900 truncate">{cat.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {count} assigned {count === 1 ? 'product' : 'products'}
                    </p>
                    {cat.description && (
                      <p className="text-xs text-slate-600 mt-2 line-clamp-2 leading-relaxed">
                        {cat.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(cat)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Category Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Category' : 'Add Category'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Category Name *
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Fresh Produce"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Description
            </label>
            <textarea
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe items included in this category..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Category Image
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                maxLength={1000}
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="Image URL or upload file"
                className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
              <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Uploading...' : 'Upload'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploading}
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg"
            >
              {saving ? 'Saving...' : editing ? 'Update Category' : 'Create Category'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reassign Products Before Category Deletion Modal */}
      <Modal
        open={Boolean(reassignTarget)}
        onClose={() => setReassignTarget(null)}
        title="Reassign Products Before Deleting"
        subtitle={
          reassignTarget
            ? `"${reassignTarget.name}" currently contains ${
                productCountByCat.get(reassignTarget.id) || 0
              } product(s).`
            : undefined
        }
      >
        {reassignTarget && (
          <form onSubmit={handleReassignAndDelete} className="space-y-4">
            <p className="text-sm text-slate-600">
              Select a destination category to reassign all assigned products before deleting{' '}
              <span className="font-medium text-slate-900">{reassignTarget.name}</span>.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Move Products To *
              </label>
              <select
                required
                value={newCategoryId}
                onChange={(e) => setNewCategoryId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {categories
                  .filter((c) => c.id !== reassignTarget.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setReassignTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg"
              >
                {saving ? 'Reassigning...' : 'Reassign & Delete Category'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
