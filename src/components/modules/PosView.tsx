import React, { useMemo, useRef, useState } from 'react';
import {
  Apple,
  Barcode,
  Beef,
  Carrot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cookie,
  CupSoda,
  Droplets,
  Egg,
  Flame,
  HeartHandshake,
  LayoutGrid,
  Leaf,
  Loader2,
  Milk,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingCart,
  Sparkles,
  Tag,
  Trash2,
  UserPlus,
  Wheat,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import { formatCurrency } from '../../lib/format';
import { completePosSaleTx, saveCustomerDoc } from '../../services/firestoreService';
import type {
  CartItem,
  PaymentMethod,
  PaymentStatus,
  Product,
  Sale,
  SaleItem,
} from '../../types';
import { ImageWithFallback } from '../ui/ImageWithFallback';
import { Modal } from '../ui/Modal';
import { InvoicePreviewModal } from './InvoicePreviewModal';

interface PosViewProps {
  cart: CartItem[];
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  onAddToCart: (product: Product) => void;
}

function getCategoryIcon(name: string) {
  const n = name.toLowerCase();
  if (n.includes('oil') || n.includes('ghee')) return Droplets;
  if (n.includes('dairy') || n.includes('milk') || n.includes('cheese') || n.includes('yogurt')) {
    return Milk;
  }
  if (n.includes('fruit')) return Apple;
  if (n.includes('veg')) return Carrot;
  if (n.includes('egg')) return Egg;
  if (n.includes('meat') || n.includes('fish') || n.includes('chicken') || n.includes('poultry')) {
    return Beef;
  }
  if (n.includes('clean') || n.includes('household') || n.includes('detergent')) return Sparkles;
  if (n.includes('personal') || n.includes('care') || n.includes('beauty') || n.includes('hygiene')) {
    return HeartHandshake;
  }
  if (n.includes('beverage') || n.includes('drink') || n.includes('juice') || n.includes('tea')) {
    return CupSoda;
  }
  if (n.includes('snack') || n.includes('biscuit') || n.includes('bakery') || n.includes('sweet')) {
    return Cookie;
  }
  if (n.includes('spice') || n.includes('masala') || n.includes('chili')) return Flame;
  if (
    n.includes('rice') ||
    n.includes('grain') ||
    n.includes('flour') ||
    n.includes('atta') ||
    n.includes('pulse') ||
    n.includes('dal')
  ) {
    return Wheat;
  }
  return Tag;
}

export function PosView({ cart, setCart, onAddToCart }: PosViewProps) {
  const { user, profile } = useAuth();
  const { loading, products, categories, customers, settings } = useStoreData();
  const { notify, confirm } = useToast();

  const sym = settings.currencySymbol || '৳';
  const tz = settings.timezone || 'Asia/Dhaka';

  const [search, setSearch] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [discountInput, setDiscountInput] = useState('0');
  const [customerId, setCustomerId] = useState('walk-in');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Paid');
  const [partialPaidInput, setPartialPaidInput] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});

  // Quick customer creation inline modal
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);

  // Completed sale invoice preview
  const [completedInvoice, setCompletedInvoice] = useState<{
    sale: Sale;
    items: SaleItem[];
  } | null>(null);

  const barcodeRef = useRef<HTMLInputElement>(null);
  const catScrollRef = useRef<HTMLDivElement>(null);

  const liveCart = useMemo(
    () =>
      cart.map((item) => {
        const liveProduct = products.find((p) => p.id === item.product.id) || item.product;
        return { ...item, product: liveProduct };
      }),
    [cart, products]
  );

  const isFractionalUnit = (unit: string) => ['kg', 'g', 'ltr', 'ml'].includes(unit);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = selectedCategory === 'all' || p.categoryId === selectedCategory;
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [products, search, selectedCategory]);

  const addToCart = (product: Product) => {
    onAddToCart(product);
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = barcodeInput.trim().toLowerCase();
    if (!code) return;
    const match = products.find((p) => p.barcode.toLowerCase() === code);
    if (!match) {
      notify('error', 'Barcode not found', `No product matches barcode "${barcodeInput.trim()}".`);
      return;
    }
    addToCart(match);
    notify('success', 'Added to cart', `${match.name} added via barcode.`);
    setBarcodeInput('');
    barcodeRef.current?.focus();
  };

  const updateCartQty = (productId: string, nextQty: number) => {
    const roundedQty = Number(nextQty.toFixed(4));
    if (roundedQty <= 0) {
      setQtyDrafts((prev) => {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      });
      setCart((prev) => prev.filter((c) => c.product.id !== productId));
      return;
    }
    const prod = products.find((p) => p.id === productId);
    if (prod && roundedQty > prod.stock) {
      notify(
        'warning',
        'Insufficient stock',
        `Maximum available stock is ${prod.stock} ${prod.unit}.`
      );
      setQtyDrafts((prev) => ({ ...prev, [productId]: String(prod.stock) }));
      setCart((prev) =>
        prev.map((c) => (c.product.id === productId ? { ...c, quantity: prod.stock } : c))
      );
      return;
    }
    setCart((prev) =>
      prev.map((c) => (c.product.id === productId ? { ...c, quantity: roundedQty } : c))
    );
  };

  const handleQtyInputChange = (productId: string, rawVal: string) => {
    setQtyDrafts((prev) => ({ ...prev, [productId]: rawVal }));
    if (rawVal.trim() === '') return;
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const prod = products.find((p) => p.id === productId);
    if (prod && parsed > prod.stock) {
      notify(
        'warning',
        'Insufficient stock',
        `Maximum available stock is ${prod.stock} ${prod.unit}.`
      );
      return;
    }
    setCart((prev) =>
      prev.map((c) =>
        c.product.id === productId ? { ...c, quantity: Number(parsed.toFixed(4)) } : c
      )
    );
  };

  const handleQtyInputBlur = (productId: string, currentQty: number) => {
    const draft = qtyDrafts[productId];
    setQtyDrafts((prev) => {
      const copy = { ...prev };
      delete copy[productId];
      return copy;
    });
    if (draft === undefined) return;
    if (draft.trim() === '') return;
    const parsed = Number(draft);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      updateCartQty(productId, 0);
      return;
    }
    const prod = products.find((p) => p.id === productId);
    if (prod && parsed > prod.stock) {
      updateCartQty(productId, prod.stock);
    } else if (parsed !== currentQty) {
      updateCartQty(productId, parsed);
    }
  };

  const subtotal = useMemo(
    () =>
      Number(
        liveCart.reduce((sum, c) => sum + c.product.sellingPrice * c.quantity, 0).toFixed(2)
      ),
    [liveCart]
  );
  const rawDiscount = Number(discountInput);
  const discount = Number(
    Math.min(subtotal, Math.max(0, Number.isFinite(rawDiscount) ? rawDiscount : 0)).toFixed(2)
  );
  const taxableBase = Math.max(0, subtotal - discount);
  const taxRate = Number(settings.taxRate ?? 5);
  const taxAmount = Number(((taxableBase * taxRate) / 100).toFixed(2));
  const totalAmount = Number((taxableBase + taxAmount).toFixed(2));
  const totalCartItems = Number(liveCart.reduce((s, c) => s + c.quantity, 0).toFixed(4));

  const handleQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!custName.trim() || custPhone.trim().length < 3) {
      notify('error', 'Invalid details', 'Enter customer name and valid phone.');
      return;
    }
    setSavingCustomer(true);
    try {
      const newCustomerId = await saveCustomerDoc({
        fullName: custName,
        phone: custPhone,
        email: '',
        address: '',
        userId: user.uid,
      });
      setCustomerId(newCustomerId);
      setCustName('');
      setCustPhone('');
      setNewCustomerOpen(false);
      notify('success', 'Customer added', `${custName.trim()} selected for this sale.`);
    } catch (err) {
      notify('error', 'Could not add customer', extractErrorMessage(err));
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleClearCart = async () => {
    if (liveCart.length === 0) return;
    const ok = await confirm({
      title: 'Clear Sale Cart',
      message: 'Remove all items from the current sale cart?',
      confirmLabel: 'Clear Cart',
      variant: 'danger',
    });
    if (!ok) return;
    setCart([]);
    setQtyDrafts({});
    setDiscountInput('0');
    notify('info', 'Cart cleared', 'All items removed from current checkout.');
  };

  const handleCompleteSale = async () => {
    if (!user || !profile) return;
    if (liveCart.length === 0) {
      notify('warning', 'Cart is empty', 'Add products before completing the sale.');
      return;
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
        notify('error', 'Invalid payment status', 'Use Paid in Full when total payable is 0.');
        return;
      }
      paidAmount = Number(partialPaidInput);
      if (!Number.isFinite(paidAmount) || paidAmount <= 0 || paidAmount >= totalAmount) {
        notify(
          'error',
          'Invalid partial payment',
          'Paid amount must be greater than 0 and less than total amount.'
        );
        return;
      }
    }
    const dueAmount = Number(Math.max(0, totalAmount - paidAmount).toFixed(2));

    const selectedCustomer = customers.find((c) => c.id === customerId);
    const customerName = selectedCustomer ? selectedCustomer.fullName : 'Walk-in Customer';
    const customerPhone = selectedCustomer ? selectedCustomer.phone : '';

    const confirmed = await confirm({
      title: 'Confirm & Complete Sale',
      message: `Issue invoice for ${customerName} (${liveCart.length} line item${
        liveCart.length === 1 ? '' : 's'
      }) totaling ${formatCurrency(totalAmount, sym)} via ${paymentMethod} (${
        paymentStatus === 'Paid' ? 'Paid in Full' : paymentStatus
      })? Inventory stock will be deducted automatically.`,
      confirmLabel: `Confirm · ${formatCurrency(totalAmount, sym)}`,
      cancelLabel: 'Review Cart',
      variant: 'primary',
    });
    if (!confirmed) return;

    setCheckingOut(true);
    try {
      const { sale: createdSale, items: builtSaleItems } = await completePosSaleTx({
        cart: liveCart,
        customerId: selectedCustomer ? selectedCustomer.id : 'walk-in',
        customerName,
        customerPhone,
        subtotal,
        discount,
        taxRate,
        taxAmount,
        totalAmount,
        paidAmount,
        dueAmount,
        paymentMethod,
        paymentStatus,
        timezone: tz,
        cashierName: profile.displayName,
        userId: user.uid,
      });

      setCompletedInvoice({ sale: createdSale, items: builtSaleItems });
      setCart([]);
      setQtyDrafts({});
      setDiscountInput('0');
      setPaymentStatus('Paid');
      setPartialPaidInput('');
      notify(
        'success',
        'Sale completed',
        `Invoice ${createdSale.invoiceNumber} issued and stock deducted.`
      );
    } catch (err) {
      notify('error', 'Checkout failed', extractErrorMessage(err));
    } finally {
      setCheckingOut(false);
    }
  };

  const scrollCategoriesBy = (delta: number) => {
    catScrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 8 cols: Search, Barcode Scanner, Horizontal Categories, Product Grid */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-4">
        {/* Search & Barcode + Categories Card */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)] space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* Search Bar */}
            <div className="relative md:col-span-6">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products by name..."
                aria-label="Search products by name or barcode"
                className="w-full pl-10 pr-8 py-2.5 text-sm bg-[#F7FAF8] border border-slate-200/90 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45] transition-all"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                  aria-label="Clear product search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Barcode Scanner Input + Press Enter + Add Button */}
            <form onSubmit={handleBarcodeSubmit} className="md:col-span-6 flex items-stretch gap-2">
              <div className="relative flex-1 flex items-center bg-[#F7FAF8] border border-slate-200/90 rounded-xl focus-within:bg-white focus-within:ring-2 focus-within:ring-[#087A45]/20 focus-within:border-[#087A45] transition-all">
                <Barcode className="w-4 h-4 text-[#087A45] ml-3.5 shrink-0 pointer-events-none" />
                <input
                  ref={barcodeRef}
                  type="text"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  placeholder="Scan Barcode"
                  aria-label="Scan barcode input"
                  className="w-full px-2.5 py-2.5 text-sm font-mono bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                <span className="hidden sm:inline-block pr-3 text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0">
                  Press Enter
                </span>
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#087A45] hover:bg-[#066338] rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </form>
          </div>

          {/* Horizontal Category Filter Strip with Icons */}
          <div className="relative flex items-center gap-1.5">
            {categories.length > 4 && (
              <button
                type="button"
                onClick={() => scrollCategoriesBy(-220)}
                className="w-8 h-8 rounded-full border border-slate-200 bg-white hover:bg-[#E9F8EF] hover:border-[#087A45]/30 text-slate-600 hover:text-[#087A45] flex items-center justify-center shrink-0 shadow-2xs transition-colors"
                aria-label="Scroll categories left"
                title="Previous categories"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}

            <div
              ref={catScrollRef}
              className="flex-1 flex items-center gap-2 overflow-x-auto scrollbar-none scroll-smooth py-0.5"
              role="tablist"
              aria-label="Product categories"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === 'all'}
                onClick={() => setSelectedCategory('all')}
                className={`h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-xl border transition-all duration-150 whitespace-nowrap shrink-0 active:scale-[0.98] ${
                  selectedCategory === 'all'
                    ? 'bg-[#087A45] text-white border-[#087A45] shadow-xs'
                    : 'bg-[#F7FAF8] text-slate-700 border-slate-200/80 hover:border-[#087A45]/40 hover:bg-[#E9F8EF]/70 hover:text-[#087A45]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>All Items</span>
              </button>

              {categories.map((cat) => {
                const Icon = getCategoryIcon(cat.name);
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-medium rounded-xl border transition-all duration-150 whitespace-nowrap shrink-0 active:scale-[0.98] ${
                      active
                        ? 'bg-[#087A45] text-white border-[#087A45] font-semibold shadow-xs'
                        : 'bg-[#F7FAF8] text-slate-700 border-slate-200/80 hover:border-[#087A45]/40 hover:bg-[#E9F8EF]/70 hover:text-[#087A45]'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active ? 'text-white' : 'text-[#087A45]'
                      }`}
                    />
                    <span>{cat.name}</span>
                  </button>
                );
              })}
            </div>

            {categories.length > 4 && (
              <button
                type="button"
                onClick={() => scrollCategoriesBy(220)}
                className="w-8 h-8 rounded-full border border-slate-200 bg-white hover:bg-[#E9F8EF] hover:border-[#087A45]/30 text-slate-600 hover:text-[#087A45] flex items-center justify-center shrink-0 shadow-2xs transition-colors"
                aria-label="Scroll categories right"
                title="More categories"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Product Selection Grid: 2 cols mobile, 3 cols medium, 4 cols large */}
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-white border border-slate-200/80 rounded-2xl p-3 h-56 flex flex-col justify-between animate-pulse"
              >
                <div className="h-24 rounded-xl bg-slate-100" />
                <div className="space-y-1.5 mt-2">
                  <div className="h-3 w-3/4 mx-auto rounded bg-slate-100" />
                  <div className="h-2.5 w-1/2 mx-auto rounded bg-slate-100" />
                </div>
                <div className="flex items-center justify-between pt-2.5 border-t border-slate-100">
                  <div className="h-4 w-14 rounded bg-slate-100" />
                  <div className="h-7 w-12 rounded-lg bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-12 text-center shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <div className="w-12 h-12 rounded-2xl bg-[#E9F8EF] text-[#087A45] flex items-center justify-center mx-auto mb-3">
              <Package className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-900">No matching products found</p>
            <p className="text-xs text-slate-500 mt-1">
              Try another search keyword or switch back to All Items.
            </p>
            {(search || selectedCategory !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSelectedCategory('all');
                }}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#087A45] bg-[#E9F8EF] hover:bg-[#d7f3e2] rounded-xl transition-colors"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredProducts.map((p) => {
              const outOfStock = p.stock <= 0;
              const lowStock = !outOfStock && p.stock <= p.minStock;
              const cartEntry = liveCart.find((c) => c.product.id === p.id);

              return (
                <article
                  key={p.id}
                  className={`group bg-white border rounded-2xl p-2.5 sm:p-3 flex flex-col justify-between transition-all duration-150 ${
                    outOfStock
                      ? 'border-slate-200/80 opacity-65'
                      : 'border-slate-200/85 hover:border-[#087A45]/45 hover:shadow-[0_6px_18px_rgba(8,122,69,0.08)] hover:-translate-y-0.5'
                  }`}
                >
                  {/* Clickable Product Preview + Details */}
                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={() => addToCart(p)}
                    className={`w-full text-center flex flex-col items-center focus:outline-none ${
                      outOfStock ? 'cursor-not-allowed' : 'cursor-pointer'
                    }`}
                  >
                    <div className="relative w-full h-24 sm:h-28 rounded-xl bg-[#F7FAF8] border border-slate-100/90 flex items-center justify-center overflow-hidden p-2">
                      <ImageWithFallback
                        src={p.imageUrl}
                        alt={p.name}
                        className="w-full h-full object-contain rounded-lg transition-transform duration-200 group-hover:scale-[1.04]"
                        fallbackClassName="w-full h-full rounded-lg bg-[#E9F8EF] text-[#087A45] flex items-center justify-center"
                      />
                      {cartEntry && (
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-[#087A45] text-white text-[10px] font-bold font-mono tabular-nums shadow-xs">
                          {cartEntry.quantity} in cart
                        </span>
                      )}
                    </div>

                    <h3 className="text-xs sm:text-[13px] font-semibold text-slate-900 line-clamp-2 leading-snug mt-2 min-h-[2.15rem]">
                      {p.name}
                    </h3>
                    <p className="text-[10.5px] font-mono text-slate-400 truncate max-w-full mt-0.5">
                      {p.barcode}
                    </p>
                  </button>

                  {/* Price, Stock Indicator & Add Button */}
                  <div className="pt-2 mt-2 border-t border-slate-100 flex items-end justify-between gap-1.5">
                    <div className="min-w-0">
                      <p className="text-sm sm:text-[15px] font-bold font-mono tabular-nums text-[#087A45] leading-none">
                        {formatCurrency(p.sellingPrice, sym)}
                      </p>
                      <p
                        className={`mt-1.5 inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold font-mono tabular-nums whitespace-nowrap ${
                          outOfStock
                            ? 'bg-red-50 text-red-700'
                            : lowStock
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-[#E9F8EF] text-[#087A45]'
                        }`}
                      >
                        {outOfStock ? 'Out of stock' : `${p.stock} ${p.unit} left`}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => addToCart(p)}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold text-white bg-[#087A45] hover:bg-[#066338] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed shadow-2xs transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{outOfStock ? 'Sold Out' : 'Add'}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Right 4/5 cols: Sticky Current Sale Cart & Checkout */}
      <aside className="lg:col-span-5 xl:col-span-4 bg-white border border-slate-200/90 rounded-2xl shadow-[0_6px_24px_rgba(15,23,42,0.05)] overflow-hidden lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:flex lg:flex-col">
        {/* Cart Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#E9F8EF] text-[#087A45] flex items-center justify-center shrink-0">
              <ShoppingCart className="w-4 h-4" />
            </div>
            <h2 className="font-display text-base font-bold text-slate-900">Current Sale Cart</h2>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium font-mono tabular-nums text-slate-600">
              {totalCartItems} item(s)
            </span>
            {liveCart.length > 0 && (
              <button
                type="button"
                onClick={handleClearCart}
                className="text-[11px] font-medium text-red-600 hover:text-red-700 px-2 py-1 rounded-lg hover:bg-red-50 transition-colors"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Customer Selector + New Customer Button */}
        <div className="px-5 py-2.5 bg-[#F7FAF8] border-b border-slate-100 flex items-center gap-2 shrink-0">
          <select
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className="flex-1 px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45]"
            aria-label="Select customer"
          >
            <option value="walk-in">Walk-in Customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName} ({c.phone})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setNewCustomerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#087A45] bg-[#E9F8EF] border border-[#087A45]/20 hover:bg-[#d7f3e2] rounded-xl whitespace-nowrap shrink-0 transition-all active:scale-[0.98]"
            title="Add New Customer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>

        {/* Cart Items or Attractive Empty Illustration */}
        <div className="max-h-72 lg:max-h-none lg:flex-1 lg:min-h-[160px] overflow-y-auto divide-y divide-slate-100">
          {liveCart.length === 0 ? (
            <div className="px-6 py-8 text-center flex flex-col items-center justify-center h-full">
              <div className="relative w-18 h-18 rounded-full bg-[#E9F8EF] flex items-center justify-center mb-3">
                <ShoppingCart className="w-8 h-8 text-[#087A45]" strokeWidth={1.75} />
                <Leaf className="w-4 h-4 text-[#087A45] absolute -top-0.5 right-1 rotate-12" />
              </div>
              <p className="text-sm font-semibold text-slate-900">No items in cart yet!</p>
              <p className="text-xs text-slate-500 mt-1 max-w-[220px]">
                Add products from the shelf or scan a barcode to start billing.
              </p>
            </div>
          ) : (
            liveCart.map((item) => {
              const fractional = isFractionalUnit(item.product.unit);
              const draftVal = qtyDrafts[item.product.id];
              const displayQty = draftVal !== undefined ? draftVal : String(item.quantity);
              return (
                <div
                  key={item.product.id}
                  className="px-4 sm:px-5 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 hover:bg-[#F7FAF8]/70 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1 basis-36">
                    <ImageWithFallback
                      src={item.product.imageUrl}
                      alt={item.product.name}
                      className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                      fallbackClassName="w-9 h-9 rounded-lg bg-[#E9F8EF] text-[#087A45] flex items-center justify-center shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {item.product.name}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                        {formatCurrency(item.product.sellingPrice, sym)} / {item.product.unit}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setQtyDrafts((prev) => {
                          const copy = { ...prev };
                          delete copy[item.product.id];
                          return copy;
                        });
                        updateCartQty(item.product.id, item.quantity - 1);
                      }}
                      className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-[#E9F8EF] hover:border-[#087A45]/30 text-slate-700 hover:text-[#087A45] transition-colors"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      min={fractional ? '0.01' : '1'}
                      max={item.product.stock}
                      step={fractional ? '0.01' : '1'}
                      value={displayQty}
                      onChange={(e) => handleQtyInputChange(item.product.id, e.target.value)}
                      onBlur={() => handleQtyInputBlur(item.product.id, item.quantity)}
                      aria-label={`Quantity for ${item.product.name}`}
                      className="w-12 text-center py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#087A45]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setQtyDrafts((prev) => {
                          const copy = { ...prev };
                          delete copy[item.product.id];
                          return copy;
                        });
                        updateCartQty(item.product.id, item.quantity + 1);
                      }}
                      className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-[#E9F8EF] hover:border-[#087A45]/30 text-slate-700 hover:text-[#087A45] transition-colors"
                      aria-label="Increase quantity"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2 ml-auto shrink-0">
                    <p className="text-xs font-bold font-mono tabular-nums text-slate-900 min-w-[4.2rem] text-right">
                      {formatCurrency(item.product.sellingPrice * item.quantity, sym)}
                    </p>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.product.id, 0)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                      aria-label={`Remove ${item.product.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Totals, Final Payable Highlight & Payment Controls */}
        <div className="p-4 sm:p-5 border-t border-slate-100 space-y-3.5 bg-[#F7FAF8]/70 shrink-0">
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatCurrency(subtotal, sym)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 text-slate-600">
              <span>Discount ({sym})</span>
              <input
                type="number"
                min="0"
                max={subtotal}
                step="0.01"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                aria-label="Discount amount"
                className="w-24 px-2.5 py-1 text-right text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#087A45]"
              />
            </div>

            <div className="flex items-center justify-between text-slate-600">
              <span>
                {settings.taxLabel || 'VAT'} ({taxRate}%)
              </span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {formatCurrency(taxAmount, sym)}
              </span>
            </div>

            {/* Highlighted Final Payable Box */}
            <div className="mt-1 px-3.5 py-2.5 rounded-xl bg-[#E9F8EF] border border-[#087A45]/15 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">Final Payable</span>
              <span className="font-display text-xl font-bold font-mono tabular-nums text-[#087A45]">
                {formatCurrency(totalAmount, sym)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl bg-white text-slate-800 focus:outline-none focus:border-[#087A45]"
              >
                <option value="Cash">Cash</option>
                <option value="Mobile Banking">Mobile Banking</option>
                <option value="Card">Card</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Payment Status
              </label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                className="w-full px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl bg-white text-slate-800 focus:outline-none focus:border-[#087A45]"
              >
                <option value="Paid">Paid in Full</option>
                <option value="Partially Paid" disabled={totalAmount <= 0}>
                  Partially Paid
                </option>
                <option value="Unpaid">Unpaid / Credit</option>
              </select>
            </div>
          </div>

          {paymentStatus === 'Partially Paid' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Amount Paid Now ({sym}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={totalAmount}
                value={partialPaidInput}
                onChange={(e) => setPartialPaidInput(e.target.value)}
                placeholder="Enter amount received"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-[#087A45]"
              />
            </div>
          )}

          <button
            type="button"
            disabled={checkingOut || cart.length === 0}
            onClick={handleCompleteSale}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-[#087A45] hover:bg-[#066338] disabled:opacity-50 disabled:cursor-not-allowed rounded-xl shadow-sm transition-all duration-150 active:scale-[0.99]"
          >
            {checkingOut ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            <span>
              {checkingOut
                ? 'Processing Sale...'
                : `Complete Sale · ${formatCurrency(totalAmount, sym)}`}
            </span>
          </button>
        </div>
      </aside>

      {/* Quick Add Customer Modal */}
      <Modal
        open={newCustomerOpen}
        onClose={() => setNewCustomerOpen(false)}
        title="Add New Customer"
        subtitle="Create a customer profile and assign it to the active sale."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleQuickCustomer} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              required
              maxLength={120}
              value={custName}
              onChange={(e) => setCustName(e.target.value)}
              placeholder="e.g. MD Rahim Uddin"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#087A45]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number *</label>
            <input
              type="text"
              required
              maxLength={30}
              value={custPhone}
              onChange={(e) => setCustPhone(e.target.value)}
              placeholder="+880 17..."
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-[#087A45]"
            />
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setNewCustomerOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCustomer}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#087A45] hover:bg-[#066338] disabled:opacity-60 rounded-xl"
            >
              {savingCustomer ? 'Saving...' : 'Save & Select'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Post-Sale Invoice Preview Modal */}
      <InvoicePreviewModal
        sale={completedInvoice?.sale || null}
        items={completedInvoice?.items || []}
        settings={settings}
        onClose={() => setCompletedInvoice(null)}
      />
    </div>
  );
}
