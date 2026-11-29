import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useStoreData } from '../../context/StoreDataContext';
import { formatCurrency } from '../../lib/format';
import { navigateTo } from '../../lib/router';
import { ImageWithFallback } from '../ui/ImageWithFallback';
import { StorefrontLayout } from './StorefrontLayout';

export function CartPage() {
  const { settings } = useStoreData();
  const {
    lines,
    totalItemCount,
    subtotal,
    discountTotal,
    netMerchandise,
    taxAmount,
    deliveryFee,
    amountUntilFreeDelivery,
    finalTotal,
    updateQuantity,
    removeFromCart,
  } = useCart();

  const sym = settings.currencySymbol || '৳';
  const freeThreshold = Math.max(0, Number(settings.freeDeliveryThreshold ?? 1500));
  const freeProgressPct =
    freeThreshold > 0 ? Math.min(100, Math.round((netMerchandise / freeThreshold) * 100)) : 100;
  const hasOutOfStockLine = lines.some((l) => l.product.stock <= 0);

  return (
    <StorefrontLayout activeNav="shop">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.08em] text-[#087A45]">
              Grocery Bag
            </p>
            <h1 className="font-display text-3xl font-bold text-[#17251D] tracking-tight mt-1">
              Shopping Cart ({totalItemCount})
            </h1>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('/shop')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#087A45] hover:text-[#075B35]"
          >
            <ArrowLeft className="w-4 h-4" />
            Continue Shopping
          </button>
        </div>

        {lines.length === 0 ? (
          <div className="bg-white border border-[#E5E7EB] rounded-3xl p-12 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#E9F8EF] text-[#087A45] flex items-center justify-center mx-auto">
              <ShoppingBag className="w-7 h-7" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#17251D]">Your cart is empty</h2>
            <p className="text-sm text-[#475569] max-w-md mx-auto">
              Explore fresh fruits, vegetables, rice, cooking oil, and dairy essentials to start
              your order.
            </p>
            <button
              type="button"
              onClick={() => navigateTo('/shop')}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-sm font-semibold transition-colors"
            >
              Browse Groceries
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Cart Lines */}
            <div className="lg:col-span-8 bg-white border border-[#E5E7EB] rounded-2xl divide-y divide-[#E5E7EB] overflow-hidden">
              {lines.map((line) => {
                const outOfStock = line.product.stock <= 0;
                return (
                  <div
                    key={line.product.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          navigateTo(`/product/${encodeURIComponent(line.product.id)}`)
                        }
                        className="w-20 h-20 rounded-xl bg-[#FAF9F5] border border-[#E5E7EB] p-1.5 flex items-center justify-center overflow-hidden shrink-0"
                        aria-label={`View ${line.product.name}`}
                      >
                        <ImageWithFallback
                          src={line.product.imageUrl}
                          alt={line.product.name}
                          className="w-full h-full object-contain"
                          fallbackClassName="w-full h-full rounded-lg bg-[#E9F8EF] text-[#087A45] flex items-center justify-center"
                          iconClassName="w-6 h-6 opacity-75"
                        />
                      </button>
                      <div className="min-w-0">
                        <p className="text-[11.5px] font-medium text-[#475569]">
                          {line.product.categoryName} · {line.product.unit}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            navigateTo(`/product/${encodeURIComponent(line.product.id)}`)
                          }
                          className="font-display text-sm sm:text-base font-semibold text-[#17251D] hover:text-[#087A45] text-left truncate block max-w-xs"
                        >
                          {line.product.name}
                        </button>
                        <div className="flex items-baseline gap-2 mt-1">
                          <span className="text-sm font-semibold font-mono tabular-nums text-[#087A45]">
                            {formatCurrency(line.discountedUnitPrice, sym)}
                          </span>
                          {line.lineDiscount > 0 && (
                            <span className="text-xs text-[#64748B] line-through font-mono tabular-nums">
                              {formatCurrency(line.unitPrice, sym)}
                            </span>
                          )}
                        </div>
                        {outOfStock && (
                          <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 mt-1">
                            <AlertTriangle className="w-3 h-3" />
                            Out of stock — remove item to proceed
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <div className="inline-flex items-center border border-[#E5E7EB] rounded-xl bg-[#FAF9F5]">
                        <button
                          type="button"
                          onClick={() => updateQuantity(line.product.id, line.quantity - 1)}
                          className="p-2 text-[#17251D] hover:text-[#087A45]"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-3 text-xs font-bold font-mono tabular-nums">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={outOfStock || line.quantity >= line.product.stock}
                          onClick={() => updateQuantity(line.product.id, line.quantity + 1)}
                          className="p-2 text-[#17251D] hover:text-[#087A45] disabled:opacity-40"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="text-right min-w-[92px]">
                        <p className="text-sm font-bold font-mono tabular-nums text-[#17251D]">
                          {formatCurrency(line.lineTotal, sym)}
                        </p>
                        <p
                          className={`text-[11px] ${
                            outOfStock ? 'text-red-600 font-medium' : 'text-[#475569]'
                          }`}
                        >
                          {outOfStock ? 'Out of stock' : `${line.product.stock} left`}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeFromCart(line.product.id)}
                        className="p-2 rounded-lg text-[#475569] hover:text-red-600 hover:bg-red-50 transition-colors"
                        aria-label={`Remove ${line.product.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Order Summary */}
            <aside className="lg:col-span-4 bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-5 lg:sticky lg:top-24">
              <h2 className="font-display text-lg font-bold text-[#17251D]">Order Summary</h2>

              <div className="p-3.5 rounded-xl bg-[#E9F8EF] space-y-2">
                {amountUntilFreeDelivery > 0 ? (
                  <p className="text-xs text-[#075B35] font-medium">
                    Add{' '}
                    <span className="font-mono font-bold">
                      {formatCurrency(amountUntilFreeDelivery, sym)}
                    </span>{' '}
                    more for complimentary delivery.
                  </p>
                ) : (
                  <p className="text-xs text-[#087A45] font-semibold">
                    You qualify for Free Delivery!
                  </p>
                )}
                {freeThreshold > 0 && (
                  <div className="h-1.5 bg-white/80 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#087A45] rounded-full transition-all duration-300"
                      style={{ width: `${freeProgressPct}%` }}
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between text-[#475569]">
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
                <div className="flex justify-between text-[#475569]">
                  <span>
                    {settings.taxLabel || 'VAT'} ({settings.taxRate || 0}%)
                  </span>
                  <span className="font-mono tabular-nums text-[#17251D]">
                    {formatCurrency(taxAmount, sym)}
                  </span>
                </div>
                <div className="flex justify-between text-[#475569]">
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

              <button
                type="button"
                disabled={hasOutOfStockLine}
                onClick={() => navigateTo('/checkout')}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#087A45] hover:bg-[#075B35] disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-semibold transition-colors"
              >
                {hasOutOfStockLine ? 'Remove Out-of-Stock Items' : 'Proceed to Checkout'}
                {!hasOutOfStockLine && <ArrowRight className="w-4 h-4" />}
              </button>
            </aside>
          </div>
        )}
      </div>
    </StorefrontLayout>
  );
}
