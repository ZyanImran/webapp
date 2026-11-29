import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Lock,
  MapPin,
  PackageCheck,
  Phone,
  Truck,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import { downloadOrderInvoicePdf, formatCurrency } from '../../lib/format';
import { navigateTo } from '../../lib/router';
import { createOnlineOrderTx } from '../../services/firestoreService';
import type { Order, OrderItem } from '../../types';
import { StorefrontLayout } from './StorefrontLayout';

export function CheckoutPage() {
  const { user, profile, signInWithGoogle } = useAuth();
  const { settings } = useStoreData();
  const {
    entries,
    lines,
    subtotal,
    discountTotal,
    taxAmount,
    deliveryFee,
    finalTotal,
    clearCart,
  } = useCart();
  const { notify } = useToast();

  const sym = settings.currencySymbol || '৳';

  const [customerName, setCustomerName] = useState(profile?.displayName || '');
  const [customerPhone, setCustomerPhone] = useState(profile?.phone || '');
  const [deliveryAddress, setDeliveryAddress] = useState(profile?.address || '');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [placing, setPlacing] = useState(false);
  const [placedResult, setPlacedResult] = useState<{
    order: Order;
    items: OrderItem[];
  } | null>(null);

  useEffect(() => {
    if (profile) {
      setCustomerName((prev) => prev || profile.displayName || '');
      setCustomerPhone((prev) => prev || profile.phone || '');
      setDeliveryAddress((prev) => prev || profile.address || '');
    }
  }, [profile]);

  if (placedResult) {
    const { order, items } = placedResult;
    return (
      <StorefrontLayout activeNav="shop">
        <div className="max-w-2xl mx-auto px-4 py-14">
          <div className="bg-white border border-[#E5E7EB] rounded-3xl p-8 sm:p-10 text-center space-y-5 shadow-[0_18px_45px_rgba(23,37,29,0.05)]">
            <div className="w-16 h-16 rounded-2xl bg-[#E9F8EF] text-[#087A45] flex items-center justify-center mx-auto">
              <PackageCheck className="w-8 h-8" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#087A45]">
                Order Confirmed in System
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#17251D] mt-1">
                Thank you, {order.customerName}!
              </h1>
              <p className="text-sm text-[#64748B] mt-2">
                Your order <span className="font-mono font-bold text-[#17251D]">{order.orderNumber}</span> has been placed via Cash on Delivery.
              </p>
            </div>

            <div className="bg-[#F5F3ED] border border-[#E5E7EB] rounded-2xl p-5 text-left text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Deliver To</span>
                <span className="font-medium text-[#17251D]">{order.deliveryAddress}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Phone</span>
                <span className="font-mono text-[#17251D]">{order.customerPhone}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Payment Method</span>
                <span className="font-medium text-[#17251D]">Cash on Delivery</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#E5E7EB] text-sm font-bold text-[#17251D]">
                <span>Amount Payable</span>
                <span className="font-mono tabular-nums text-[#087A45]">
                  {formatCurrency(order.totalAmount, sym)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => downloadOrderInvoicePdf(order, items, settings)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-xs font-semibold text-[#17251D] hover:bg-[#F5F3ED]"
              >
                <Download className="w-4 h-4" />
                Download Receipt PDF
              </button>
              <button
                type="button"
                onClick={() => navigateTo('/orders')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-xs font-semibold"
              >
                Track My Order
              </button>
            </div>
          </div>
        </div>
      </StorefrontLayout>
    );
  }

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) {
      notify('error', 'Sign in required', 'Please sign in with a verified account to place your order.');
      return;
    }
    if (lines.length === 0) {
      notify('warning', 'Cart is empty', 'Add products to your cart before checking out.');
      return;
    }
    if (customerName.trim().length < 2) {
      notify('error', 'Name required', 'Enter the recipient full name.');
      return;
    }
    if (customerPhone.trim().length < 5) {
      notify('error', 'Phone required', 'Enter a valid contact phone number.');
      return;
    }
    if (deliveryAddress.trim().length < 5) {
      notify('error', 'Delivery address required', 'Enter a complete delivery street & area.');
      return;
    }

    setPlacing(true);
    try {
      const result = await createOnlineOrderTx({
        userId: user.uid,
        customerName,
        customerPhone,
        deliveryAddress,
        deliveryInstructions,
        items: entries,
        settings,
      });
      await clearCart();
      setPlacedResult(result);
      notify('success', 'Order placed', `Order ${result.order.orderNumber} submitted.`);
    } catch (err) {
      notify('error', 'Checkout failed', extractErrorMessage(err));
    } finally {
      setPlacing(false);
    }
  };

  return (
    <StorefrontLayout activeNav="shop">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <button
          type="button"
          onClick={() => navigateTo('/cart')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#64748B] hover:text-[#087A45] mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Cart
        </button>

        <h1 className="font-display text-3xl font-bold text-[#17251D] tracking-tight mb-8">
          Checkout
        </h1>

        {lines.length === 0 ? (
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center space-y-3">
            <p className="text-sm text-[#64748B]">Your shopping cart is currently empty.</p>
            <button
              type="button"
              onClick={() => navigateTo('/shop')}
              className="px-5 py-2.5 rounded-xl bg-[#087A45] text-white text-xs font-semibold"
            >
              Browse Products
            </button>
          </div>
        ) : !user || !user.emailVerified ? (
          <div className="bg-white border border-[#E5E7EB] rounded-3xl p-8 max-w-xl mx-auto text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#E9F8EF] text-[#087A45] flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#17251D]">
              {user && !user.emailVerified
                ? 'Verify Your Email to Checkout'
                : 'Sign In to Complete Your Order'}
            </h2>
            <p className="text-sm text-[#64748B]">
              {user && !user.emailVerified
                ? `Please verify ${user.email} so you can track deliveries and receive order updates.`
                : 'Your cart items are saved safely. Sign in or create an account in seconds to place your delivery order.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {!user && (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="px-5 py-2.5 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F5F3ED] text-xs font-semibold text-[#17251D]"
                >
                  Continue with Google
                </button>
              )}
              <button
                type="button"
                onClick={() => navigateTo('/login')}
                className="px-5 py-2.5 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-xs font-semibold"
              >
                {user && !user.emailVerified ? 'Complete Email Verification' : 'Sign In / Create Account'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Delivery Form */}
            <div className="lg:col-span-7 bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 space-y-6">
              <div>
                <h2 className="font-display text-lg font-bold text-[#17251D]">
                  Delivery Information
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Delivered directly to your home or office.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#17251D] mb-1.5">
                    Recipient Full Name *
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Full name"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#17251D] mb-1.5">
                    Mobile Phone *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      maxLength={30}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="+880 17XX-XXXXXX"
                      className="w-full pl-9 pr-3 py-2.5 text-sm font-mono border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#17251D] mb-1.5">
                  Delivery Address *
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-[#64748B] absolute left-3 top-3" />
                  <textarea
                    required
                    rows={2}
                    maxLength={300}
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="House / Flat, Road, Area, City"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#17251D] mb-1.5">
                  Delivery Instructions (Optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={deliveryInstructions}
                  onChange={(e) => setDeliveryInstructions(e.target.value)}
                  placeholder="Call on arrival, leave with security guard, etc."
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45]"
                />
              </div>

              <div className="pt-4 border-t border-[#E5E7EB]">
                <p className="text-xs font-semibold text-[#17251D] mb-3">Payment Method</p>
                <div className="p-4 rounded-2xl border-2 border-[#087A45] bg-[#E9F8EF]/55 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#087A45] text-white flex items-center justify-center shrink-0">
                      <Truck className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#17251D]">Cash on Delivery</p>
                      <p className="text-xs text-[#64748B]">
                        Pay in cash when your groceries arrive at your door.
                      </p>
                    </div>
                  </div>
                  <CheckCircle2 className="w-5 h-5 text-[#087A45] shrink-0" />
                </div>
              </div>
            </div>

            {/* Order Summary */}
            <aside className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-5 lg:sticky lg:top-24">
              <h2 className="font-display text-lg font-bold text-[#17251D]">Order Summary</h2>

              <div className="max-h-60 overflow-y-auto divide-y divide-[#E5E7EB] pr-1">
                {lines.map((l) => (
                  <div key={l.product.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-[#17251D] truncate">{l.product.name}</p>
                      <p className="text-[#64748B] font-mono tabular-nums">
                        {l.quantity} {l.product.unit} × {formatCurrency(l.discountedUnitPrice, sym)}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-[#17251D] shrink-0">
                      {formatCurrency(l.lineTotal, sym)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-[#E5E7EB] space-y-2 text-sm">
                <div className="flex justify-between text-[#64748B]">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums text-[#17251D]">
                    {formatCurrency(subtotal, sym)}
                  </span>
                </div>
                {discountTotal > 0 && (
                  <div className="flex justify-between text-[#087A45]">
                    <span>Product Discounts</span>
                    <span className="font-mono tabular-nums">
                      - {formatCurrency(discountTotal, sym)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-[#64748B]">
                  <span>
                    {settings.taxLabel || 'VAT'} ({settings.taxRate || 0}%)
                  </span>
                  <span className="font-mono tabular-nums text-[#17251D]">
                    {formatCurrency(taxAmount, sym)}
                  </span>
                </div>
                <div className="flex justify-between text-[#64748B]">
                  <span>Delivery Fee</span>
                  <span className="font-mono tabular-nums text-[#17251D]">
                    {deliveryFee === 0 ? 'Free' : formatCurrency(deliveryFee, sym)}
                  </span>
                </div>
                <div className="pt-3 border-t border-[#E5E7EB] flex justify-between items-baseline">
                  <span className="font-display font-bold text-base text-[#17251D]">Total</span>
                  <span className="font-display font-bold text-xl font-mono tabular-nums text-[#087A45]">
                    {formatCurrency(finalTotal, sym)}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2 text-[11px] text-[#64748B] bg-[#F5F3ED] p-3 rounded-xl">
                <AlertCircle className="w-4 h-4 text-[#087A45] shrink-0 mt-0.5" />
                <span>
                  Stock availability and final prices are verified directly against live store
                  records upon submission.
                </span>
              </div>

              <button
                type="submit"
                disabled={placing}
                className="w-full py-3.5 px-5 rounded-xl bg-[#087A45] hover:bg-[#075B35] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {placing ? 'Placing Order...' : `Place Order · ${formatCurrency(finalTotal, sym)}`}
              </button>
            </aside>
          </form>
        )}
      </div>
    </StorefrontLayout>
  );
}
