import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Heart,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Truck,
  XCircle,
} from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useStoreData } from '../../context/StoreDataContext';
import { formatCurrency, getDiscountedPrice } from '../../lib/format';
import { navigateTo } from '../../lib/router';
import { ImageWithFallback } from '../ui/ImageWithFallback';
import { ProductCard } from './ProductCard';
import { StorefrontLayout } from './StorefrontLayout';

interface ProductDetailPageProps {
  productId: string;
}

export function ProductDetailPage({ productId }: ProductDetailPageProps) {
  const { products, catalogLoading, settings } = useStoreData();
  const { entries, addToCart, updateQuantity, toggleWishlist, isInWishlist } = useCart();

  const [qty, setQty] = useState(1);
  const sym = settings.currencySymbol || '৳';
  const freeThreshold = Number(settings.freeDeliveryThreshold ?? 1500);

  const product = useMemo(
    () => products.find((p) => p.id === productId),
    [products, productId]
  );

  const related = useMemo(() => {
    if (!product) return [];
    return products
      .filter((p) => p.id !== product.id && p.categoryId === product.categoryId)
      .slice(0, 4);
  }, [products, product]);

  if (catalogLoading) {
    return (
      <StorefrontLayout activeNav="shop">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="h-[460px] bg-white border border-[#E5E7EB] rounded-3xl animate-pulse" />
        </div>
      </StorefrontLayout>
    );
  }

  if (!product) {
    return (
      <StorefrontLayout activeNav="shop">
        <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#17251D]">Product Not Found</h1>
          <p className="text-sm text-[#475569]">
            This product may have been removed or is temporarily unavailable.
          </p>
          <button
            type="button"
            onClick={() => navigateTo('/shop')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#087A45] text-white text-sm font-semibold"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to Shop
          </button>
        </div>
      </StorefrontLayout>
    );
  }

  const discountPct = Number(product.discountPercent || 0);
  const finalPrice = getDiscountedPrice(product.sellingPrice, discountPct);
  const saved = isInWishlist(product.id);
  const outOfStock = product.stock <= 0;
  const lowStock = !outOfStock && product.stock <= product.minStock;
  const maxSelectable = Math.max(1, Math.floor(product.stock));
  const cartEntry = entries.find((e) => e.productId === product.id);
  const inCartQty = cartEntry?.quantity || 0;

  return (
    <StorefrontLayout activeNav="shop">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <button
          type="button"
          onClick={() => navigateTo('/shop')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#087A45] mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Groceries
        </button>

        <div className="bg-white border border-[#E5E7EB] rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Fixed Aspect Image Container with object-contain */}
          <div className="lg:col-span-6 bg-[#FAF9F5] border-b lg:border-b-0 lg:border-r border-[#E5E7EB] aspect-[4/3] lg:aspect-auto lg:min-h-[460px] p-6 sm:p-10 flex items-center justify-center relative">
            <ImageWithFallback
              src={product.imageUrl}
              alt={product.name}
              loading="eager"
              className={`w-full h-full max-h-[380px] object-contain ${
                outOfStock ? 'opacity-60 grayscale-[25%]' : ''
              }`}
              fallbackClassName="w-full h-72 rounded-2xl bg-[#E9F8EF] text-[#087A45] flex items-center justify-center"
              iconClassName="w-14 h-14 opacity-70"
            />
            {discountPct > 0 && (
              <span className="absolute top-5 left-5 px-3 py-1 rounded-lg bg-[#087A45] text-white text-xs font-semibold font-mono tabular-nums shadow-xs">
                {discountPct}% OFF
              </span>
            )}
          </div>

          {/* Purchase Info Module */}
          <div className="lg:col-span-6 p-7 sm:p-10 lg:p-12 flex flex-col justify-between gap-8">
            <div className="space-y-5">
              <div>
                <p className="text-xs font-semibold tracking-[0.06em] text-[#087A45]">
                  {product.categoryName} · SKU {product.barcode}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#17251D] tracking-tight mt-2 text-balance">
                  {product.name}
                </h1>
              </div>

              <div className="flex items-baseline gap-3 flex-wrap">
                <span className="font-display text-3xl font-bold text-[#17251D] font-mono tabular-nums">
                  {formatCurrency(finalPrice, sym)}
                </span>
                <span className="text-sm text-[#475569]">/ {product.unit}</span>
                {discountPct > 0 && (
                  <span className="text-base text-[#64748B] line-through font-mono tabular-nums">
                    {formatCurrency(product.sellingPrice, sym)}
                  </span>
                )}
              </div>

              {/* Dynamic Firebase Stock Status */}
              <div
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
                  outOfStock
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : lowStock
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-[#E9F8EF] border-[#087A45]/20 text-[#075B35]'
                }`}
              >
                {outOfStock ? (
                  <XCircle className="w-4 h-4 shrink-0" />
                ) : lowStock ? (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {outOfStock
                    ? 'Out of Stock'
                    : lowStock
                    ? `Low Stock · Only ${product.stock} ${product.unit} left`
                    : `In Stock · ${product.stock} ${product.unit} available`}
                </span>
              </div>

              <p className="text-sm text-[#475569] leading-relaxed">
                {product.description ||
                  'Freshly packed and quality-checked daily from our neighborhood store shelves.'}
              </p>

              {/* Quantity & Cart Actions */}
              {inCartQty > 0 && !outOfStock ? (
                <div className="pt-2 space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div
                      className="inline-flex items-center border border-[#087A45]/30 rounded-xl bg-[#E9F8EF]"
                      role="group"
                      aria-label={`Cart quantity for ${product.name}`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          updateQuantity(
                            product.id,
                            inCartQty - 1 <= 0 ? 0 : Number((inCartQty - 1).toFixed(4))
                          )
                        }
                        className="p-3 text-[#075B35] hover:bg-[#087A45] hover:text-white rounded-l-[11px] transition-colors"
                        aria-label="Decrease cart quantity"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="px-5 text-sm font-bold font-mono tabular-nums text-[#075B35]">
                        {inCartQty} in cart
                      </span>
                      <button
                        type="button"
                        disabled={inCartQty >= product.stock}
                        onClick={() =>
                          updateQuantity(product.id, Number((inCartQty + 1).toFixed(4)))
                        }
                        className="p-3 text-[#075B35] hover:bg-[#087A45] hover:text-white disabled:opacity-40 rounded-r-[11px] transition-colors"
                        aria-label="Increase cart quantity"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigateTo('/cart')}
                      className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-sm font-semibold transition-colors"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      View Cart
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleWishlist(product)}
                      aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'}
                      className={`p-3 rounded-xl border transition-colors ${
                        saved
                          ? 'border-red-200 bg-red-50 text-red-500'
                          : 'border-[#E5E7EB] bg-white text-[#475569] hover:text-[#17251D]'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center border border-[#E5E7EB] rounded-xl bg-[#FAF9F5]">
                    <button
                      type="button"
                      disabled={outOfStock || qty <= 1}
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      className="p-3 text-[#17251D] hover:text-[#087A45] disabled:opacity-40"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="px-4 text-sm font-bold font-mono tabular-nums text-[#17251D]">
                      {qty}
                    </span>
                    <button
                      type="button"
                      disabled={outOfStock || qty >= maxSelectable}
                      onClick={() => setQty((q) => Math.min(maxSelectable, q + 1))}
                      className="p-3 text-[#17251D] hover:text-[#087A45] disabled:opacity-40"
                      aria-label="Increase quantity"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={() => addToCart(product, qty)}
                    className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#087A45] hover:bg-[#075B35] disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-semibold transition-colors"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    {outOfStock ? 'Out of Stock' : 'Add to Cart'}
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleWishlist(product)}
                    aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'}
                    className={`p-3.5 rounded-xl border transition-colors ${
                      saved
                        ? 'border-red-200 bg-red-50 text-red-500'
                        : 'border-[#E5E7EB] bg-white text-[#475569] hover:text-[#17251D]'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                  </button>
                </div>
              )}
            </div>

            <div className="pt-6 border-t border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-[#475569]">
              <div className="flex items-start gap-2.5">
                <Truck className="w-4 h-4 text-[#087A45] shrink-0 mt-0.5" />
                <span>
                  Free delivery above {formatCurrency(freeThreshold, sym)}. Cash on Delivery
                  available.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#087A45] shrink-0 mt-0.5" />
                <span>Live store shelf availability verified at checkout.</span>
              </div>
            </div>
          </div>
        </div>

        {/* Related Products */}
        {related.length > 0 && (
          <section className="mt-16">
            <h2 className="font-display text-2xl font-bold text-[#17251D] tracking-tight mb-6">
              More in {product.categoryName}
            </h2>
            <div className="grid grid-cols-1 min-[460px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              {related.map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>
          </section>
        )}
      </div>
    </StorefrontLayout>
  );
}
