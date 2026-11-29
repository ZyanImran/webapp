import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Heart,
  LogOut,
  Package,
  Save,
  ShieldCheck,
  User as UserIcon,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import { downloadOrderInvoicePdf, formatCurrency, formatDateTime } from '../../lib/format';
import { navigateTo } from '../../lib/router';
import { cancelOwnPendingOrderTx } from '../../services/firestoreService';
import type { Order, OrderStatus } from '../../types';
import { ProductCard } from './ProductCard';
import { StorefrontLayout } from './StorefrontLayout';

const STATUS_STEPS: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Packed',
  'Out for Delivery',
  'Delivered',
];

interface CustomerAccountPageProps {
  initialTab: 'profile' | 'orders' | 'wishlist';
}

export function CustomerAccountPage({ initialTab }: CustomerAccountPageProps) {
  const { user, profile, isStaff, updateCustomerProfile, logout } = useAuth();
  const { orders, orderItems, products, settings } = useStoreData();
  const { wishlistIds } = useCart();
  const { notify, confirm } = useToast();

  const [tab, setTab] = useState<'profile' | 'orders' | 'wishlist'>(initialTab);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [address, setAddress] = useState(profile?.address || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const sym = settings.currencySymbol || '৳';
  const tz = settings.timezone || 'Asia/Dhaka';
  const isVerifiedUser = Boolean(user && user.emailVerified && profile);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setPhone(profile.phone || '');
      setAddress(profile.address || '');
    }
  }, [profile]);

  const savedProducts = useMemo(
    () => products.filter((p) => wishlistIds.includes(p.id)),
    [products, wishlistIds]
  );

  const myOrders = useMemo(() => {
    if (!user) return [];
    return orders.filter((o) => o.userId === user.uid);
  }, [orders, user]);

  // Allow guests to view and manage their local wishlist directly on /wishlist
  if (!isVerifiedUser && tab === 'wishlist') {
    return (
      <StorefrontLayout activeNav="shop">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
          <div className="bg-white border border-[#E5E7EB] rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-[0.08em] text-[#087A45]">
                Saved Wishlist
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#17251D] mt-1">
                Saved Groceries ({savedProducts.length})
              </h1>
              <p className="text-sm text-[#475569] mt-1">
                Sign in anytime to sync your wishlist across devices and checkout faster.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('/login')}
              className="px-5 py-2.5 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Sign In to Sync
            </button>
          </div>

          {savedProducts.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-12 text-center space-y-3">
              <Heart className="w-8 h-8 text-[#087A45] mx-auto" />
              <h2 className="font-display text-lg font-bold text-[#17251D]">No saved items yet</h2>
              <p className="text-sm text-[#475569]">
                Tap the heart icon on any grocery item to save it for later.
              </p>
              <button
                type="button"
                onClick={() => navigateTo('/shop')}
                className="px-5 py-2.5 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-xs font-semibold transition-colors"
              >
                Explore Groceries
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 min-[460px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              {savedProducts.map((prod) => (
                <ProductCard key={prod.id} product={prod} />
              ))}
            </div>
          )}
        </div>
      </StorefrontLayout>
    );
  }

  if (!isVerifiedUser || !profile) {
    return (
      <StorefrontLayout>
        <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
          <div className="bg-white border border-[#E5E7EB] rounded-3xl p-8 space-y-4">
            <h1 className="font-display text-2xl font-bold text-[#17251D]">Sign In Required</h1>
            <p className="text-sm text-[#475569]">
              Sign in with your verified account to manage your profile, saved items, and orders.
            </p>
            <button
              type="button"
              onClick={() => navigateTo('/login')}
              className="px-6 py-3 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-sm font-semibold transition-colors"
            >
              Sign In
            </button>
          </div>
        </div>
      </StorefrontLayout>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateCustomerProfile({ displayName, phone, address });
      notify('success', 'Profile saved', 'Your delivery details have been updated.');
    } catch (err) {
      notify('error', 'Update failed', extractErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCancelOrder = async (order: Order) => {
    const ok = await confirm({
      title: 'Cancel Order',
      message: `Cancel order ${order.orderNumber}? This cannot be undone.`,
      confirmLabel: 'Cancel Order',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await cancelOwnPendingOrderTx(order.id);
      notify('success', 'Order cancelled', `${order.orderNumber} was cancelled.`);
      if (selectedOrder?.id === order.id) {
        setSelectedOrder({ ...order, status: 'Cancelled' });
      }
    } catch (err) {
      notify('error', 'Could not cancel', extractErrorMessage(err));
    }
  };

  return (
    <StorefrontLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        {/* Account Header */}
        <div className="bg-white border border-[#E5E7EB] rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.08em] text-[#087A45]">
              Customer Account
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#17251D] mt-1">
              Hello, {profile.displayName}
            </h1>
            <p className="text-sm text-[#475569] mt-0.5">{profile.email}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isStaff && (
              <button
                type="button"
                onClick={() => navigateTo('/admin')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#E9F8EF] text-[#075B35] text-xs font-semibold hover:bg-[#087A45] hover:text-white transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                Open Admin / POS
              </button>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-xs font-semibold text-[#17251D] hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          {[
            { id: 'orders' as const, label: `My Orders (${myOrders.length})`, icon: Package },
            { id: 'profile' as const, label: 'Profile & Address', icon: UserIcon },
            { id: 'wishlist' as const, label: `Saved Items (${savedProducts.length})`, icon: Heart },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#087A45] text-white'
                    : 'bg-white border border-[#E5E7EB] text-[#17251D] hover:border-[#087A45]/40'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Orders Tab */}
        {tab === 'orders' && (
          <div className="space-y-4">
            {myOrders.length === 0 ? (
              <div className="bg-white border border-[#E5E7EB] rounded-2xl p-12 text-center space-y-3">
                <Package className="w-8 h-8 text-[#087A45] mx-auto" />
                <h2 className="font-display text-lg font-bold text-[#17251D]">No online orders yet</h2>
                <p className="text-sm text-[#475569]">
                  When you place an order, you can follow confirmation, packing, and delivery here.
                </p>
                <button
                  type="button"
                  onClick={() => navigateTo('/shop')}
                  className="px-5 py-2.5 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-xs font-semibold transition-colors"
                >
                  Browse Groceries
                </button>
              </div>
            ) : (
              myOrders.map((order) => {
                const items = orderItems.filter((it) => it.orderId === order.id);
                const isExpanded = selectedOrder?.id === order.id;
                const activeStepIdx = STATUS_STEPS.indexOf(order.status);

                return (
                  <div
                    key={order.id}
                    className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-3 flex-wrap">
                          <span className="font-mono text-sm font-bold text-[#17251D]">
                            {order.orderNumber}
                          </span>
                          <span className="text-xs text-[#475569]">
                            {formatDateTime(order.createdAt, tz)}
                          </span>
                        </div>
                        <p className="text-xs text-[#475569] mt-1">
                          {order.itemCount} item(s) · {order.deliveryAddress}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <span
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                            order.status === 'Delivered'
                              ? 'bg-[#E9F8EF] text-[#075B35]'
                              : order.status === 'Cancelled'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {order.status}
                        </span>
                        <span className="font-display font-bold text-base font-mono tabular-nums text-[#17251D]">
                          {formatCurrency(order.totalAmount, sym)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(isExpanded ? null : order)}
                          className="px-3 py-1.5 rounded-xl border border-[#E5E7EB] text-xs font-semibold text-[#17251D] hover:bg-[#FAF9F5]"
                        >
                          {isExpanded ? 'Hide Details' : 'Track & Details'}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="pt-4 border-t border-[#E5E7EB] space-y-5">
                        {order.status === 'Cancelled' ? (
                          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                            <XCircle className="w-4 h-4 shrink-0" />
                            <span>This order was cancelled.</span>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                            {STATUS_STEPS.map((step, idx) => {
                              const done = activeStepIdx >= idx;
                              return (
                                <div
                                  key={step}
                                  className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                                    done
                                      ? 'bg-[#E9F8EF] border-[#087A45]/30 text-[#075B35] font-semibold'
                                      : 'bg-[#FAF9F5] border-[#E5E7EB] text-[#475569]'
                                  }`}
                                >
                                  <CheckCircle2
                                    className={`w-4 h-4 shrink-0 ${
                                      done ? 'text-[#087A45]' : 'text-slate-300'
                                    }`}
                                  />
                                  <span className="truncate">{step}</span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="border border-[#E5E7EB] rounded-xl divide-y divide-[#E5E7EB]">
                          {items.map((it) => (
                            <div
                              key={it.id}
                              className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-medium text-[#17251D] truncate">
                                  {it.productName}
                                </p>
                                <p className="text-[#475569] font-mono">
                                  {it.quantity} {it.unit} × {formatCurrency(it.sellingPrice, sym)}
                                </p>
                              </div>
                              <span className="font-mono tabular-nums font-semibold text-[#17251D]">
                                {formatCurrency(it.lineTotal, sym)}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="text-[#475569] space-y-0.5">
                            <p>
                              Payment:{' '}
                              <span className="font-medium text-[#17251D]">
                                {order.paymentMethod}
                              </span>{' '}
                              ({order.paymentStatus})
                            </p>
                            {order.deliveryInstructions && (
                              <p>Notes: {order.deliveryInstructions}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => downloadOrderInvoicePdf(order, items, settings)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E5E7EB] font-semibold text-[#17251D] hover:bg-[#FAF9F5]"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Receipt PDF
                            </button>
                            {order.status === 'Pending' && (
                              <button
                                type="button"
                                onClick={() => handleCancelOrder(order)}
                                className="px-3.5 py-2 rounded-xl bg-red-50 text-red-700 border border-red-200 font-semibold hover:bg-red-100"
                              >
                                Cancel Order
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Profile Tab */}
        {tab === 'profile' && (
          <form
            onSubmit={handleSaveProfile}
            className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 max-w-2xl space-y-5"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-[#17251D]">
                Profile &amp; Saved Delivery Address
              </h2>
              <p className="text-xs text-[#475569] mt-0.5">
                Used to prefill your future grocery checkouts automatically.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#17251D] mb-1">Full Name *</label>
              <input
                type="text"
                required
                maxLength={100}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#17251D] mb-1">
                Default Phone Number
              </label>
              <input
                type="tel"
                maxLength={30}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+880 17XX-XXXXXX"
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#17251D] mb-1">
                Default Delivery Address
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="House, Road, Area, City"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45]"
              />
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#087A45] hover:bg-[#075B35] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              <Save className="w-4 h-4" />
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </form>
        )}

        {/* Wishlist Tab */}
        {tab === 'wishlist' && (
          <div>
            {savedProducts.length === 0 ? (
              <div className="bg-white border border-[#E5E7EB] rounded-2xl p-12 text-center space-y-3">
                <Heart className="w-8 h-8 text-[#087A45] mx-auto" />
                <h2 className="font-display text-lg font-bold text-[#17251D]">No saved items yet</h2>
                <p className="text-sm text-[#475569]">
                  Tap the heart icon on any grocery item to save it for later.
                </p>
                <button
                  type="button"
                  onClick={() => navigateTo('/shop')}
                  className="px-5 py-2.5 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-xs font-semibold transition-colors"
                >
                  Explore Groceries
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 min-[460px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                {savedProducts.map((prod) => (
                  <ProductCard key={prod.id} product={prod} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </StorefrontLayout>
  );
}
