import React from 'react';
import { AlertTriangle, CheckCircle2, Heart, Minus, Plus, XCircle } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useStoreData } from '../../context/StoreDataContext';
import { formatCurrency, getDiscountedPrice } from '../../lib/format';
import { navigateTo } from '../../lib/router';
import type { Product } from '../../types';
import { ImageWithFallback } from '../ui/ImageWithFallback';

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const { settings } = useStoreData();
  const { entries, addToCart, updateQuantity, toggleWishlist, isInWishlist } = useCart();

  const sym = settings.currencySymbol || '৳';
  const discountPct = Number(product.discountPercent || 0);
  const finalPrice = getDiscountedPrice(product.sellingPrice, discountPct);
  const saved = isInWishlist(product.id);
  const outOfStock = product.stock <= 0;
  const lowStock = !outOfStock && product.stock <= product.minStock;

  const cartEntry = entries.find((e) => e.productId === product.id);
  const cartQty = cartEntry?.quantity || 0;
  const atStockLimit = cartQty >= product.stock;

  const handleDecrease = () => {
    const nextQty = Number((cartQty - 1).toFixed(4));
    updateQuantity(product.id, nextQty <= 0 ? 0 : nextQty);
  };

  const handleIncrease = () => {
    if (atStockLimit) return;
    const nextQty = Number((cartQty + 1).toFixed(4));
    updateQuantity(product.id, nextQty);
  };

  return (
    <article className="group bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:border-[#087A45]/40 hover:shadow-[0_14px_32px_rgba(23,37,29,0.07)]">
      <div>
        {/* Uniform Fixed Aspect Container with object-contain */}
        <div className="relative aspect-[4/3] bg-[#FAF9F5] border-b border-[#E5E7EB]/70 overflow-hidden">
          <button
            type="button"
            onClick={() => navigateTo(`/product/${encodeURIComponent(product.id)}`)}
            className="w-full h-full p-4 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#087A45]/50"
            aria-label={`View details for ${product.name}`}
          >
            <ImageWithFallback
              src={product.imageUrl}
              alt={product.name}
              className={`w-full h-full object-contain transition-transform duration-300 ease-out group-hover:scale-[1.04] ${
                outOfStock ? 'opacity-60 grayscale-[25%]' : ''
              }`}
              fallbackClassName="w-full h-full rounded-xl bg-[#E9F8EF]/80 text-[#087A45] flex items-center justify-center"
              iconClassName="w-9 h-9 opacity-70"
            />
          </button>

          {discountPct > 0 && (
            <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#087A45] text-white text-[11px] font-semibold font-mono tabular-nums shadow-xs">
              {discountPct}% OFF
            </span>
          )}

          <button
            type="button"
            onClick={() => toggleWishlist(product)}
            aria-label={
              saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`
            }
            aria-pressed={saved}
            className={`absolute top-3 right-3 w-9 h-9 rounded-full flex items-center justify-center border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A45]/40 ${
              saved
                ? 'bg-white border-red-200 text-red-500 shadow-xs'
                : 'bg-white/95 border-[#E5E7EB] text-[#475569] hover:text-[#17251D] hover:border-[#087A45]/30'
            }`}
          >
            <Heart className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Category & Title */}
        <div className="px-4 pt-3.5 pb-2">
          <p className="text-[11.5px] font-medium text-[#475569] truncate">
            {product.categoryName} · {product.unit}
          </p>
          <button
            type="button"
            onClick={() => navigateTo(`/product/${encodeURIComponent(product.id)}`)}
            className="mt-1 text-left block w-full focus-visible:outline-none focus-visible:underline"
          >
            <h3 className="font-display text-[15px] font-semibold text-[#17251D] leading-snug line-clamp-2 min-h-[2.6rem] group-hover:text-[#087A45] transition-colors">
              {product.name}
            </h3>
          </button>
        </div>
      </div>

      {/* Price, Stock Indicator & Add / Quantity Stepper */}
      <div className="px-4 pb-4 pt-1 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 flex-wrap min-w-0">
            <span className="font-display text-[17px] font-bold text-[#17251D] font-mono tabular-nums">
              {formatCurrency(finalPrice, sym)}
            </span>
            {discountPct > 0 && (
              <span className="text-xs text-[#64748B] line-through font-mono tabular-nums">
                {formatCurrency(product.sellingPrice, sym)}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E5E7EB]/70">
          <div
            className={`inline-flex items-center gap-1 text-[11.5px] font-medium min-w-0 ${
              outOfStock
                ? 'text-red-700'
                : lowStock
                ? 'text-amber-700'
                : 'text-[#087A45]'
            }`}
          >
            {outOfStock ? (
              <XCircle className="w-3.5 h-3.5 shrink-0" />
            ) : lowStock ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">
              {outOfStock
                ? 'Out of Stock'
                : lowStock
                ? `Low Stock (${product.stock})`
                : 'In Stock'}
            </span>
          </div>

          {cartQty > 0 && !outOfStock ? (
            <div
              className="inline-flex items-center rounded-xl border border-[#087A45]/30 bg-[#E9F8EF] shrink-0"
              role="group"
              aria-label={`Quantity in cart for ${product.name}`}
            >
              <button
                type="button"
                onClick={handleDecrease}
                aria-label={`Decrease quantity of ${product.name}`}
                className="w-8 h-8 flex items-center justify-center text-[#075B35] hover:bg-[#087A45] hover:text-white rounded-l-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A45]"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-2.5 text-xs font-bold font-mono tabular-nums text-[#075B35] min-w-[26px] text-center">
                {cartQty}
              </span>
              <button
                type="button"
                disabled={atStockLimit}
                onClick={handleIncrease}
                aria-label={`Increase quantity of ${product.name}`}
                className="w-8 h-8 flex items-center justify-center text-[#075B35] hover:bg-[#087A45] hover:text-white disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[#075B35] rounded-r-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A45]"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={outOfStock}
              onClick={() => addToCart(product, 1)}
              className="inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-[#087A45] hover:bg-[#075B35] disabled:bg-slate-200 disabled:text-slate-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A45]/40 focus-visible:ring-offset-1"
            >
              <Plus className="w-3.5 h-3.5" />
              {outOfStock ? 'Sold Out' : 'Add'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
