import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useStoreData } from '../../context/StoreDataContext';
import { getDiscountedPrice } from '../../lib/format';
import { navigateTo } from '../../lib/router';
import { ProductCard } from './ProductCard';
import { StorefrontLayout } from './StorefrontLayout';

interface ShopPageProps {
  searchQueryString: string;
}

function ShopProductSkeleton() {
  return (
    <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden flex flex-col justify-between animate-pulse">
      <div>
        <div className="aspect-[4/3] bg-[#FAF9F5]" />
        <div className="p-4 space-y-2.5">
          <div className="h-3 w-24 bg-slate-200/80 rounded" />
          <div className="h-4 w-4/5 bg-slate-200 rounded" />
          <div className="h-4 w-3/5 bg-slate-200/70 rounded" />
        </div>
      </div>
      <div className="px-4 pb-4 pt-2 flex items-center justify-between gap-2">
        <div className="h-5 w-20 bg-slate-200 rounded" />
        <div className="h-8 w-20 bg-slate-200 rounded-xl" />
      </div>
    </div>
  );
}

export function ShopPage({ searchQueryString }: ShopPageProps) {
  const { categories, products, catalogLoading, settings } = useStoreData();
  const sym = settings.currencySymbol || '৳';

  const params = useMemo(() => new URLSearchParams(searchQueryString), [searchQueryString]);
  const initialQ = params.get('q') || '';
  const initialCat = params.get('category') || 'all';
  const initialOffer = params.get('offer') === '1';

  const [query, setQuery] = useState(initialQ);
  const [selectedCategory, setSelectedCategory] = useState(initialCat);
  const [onlyOffers, setOnlyOffers] = useState(initialOffer);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sortBy, setSortBy] = useState<
    'popular' | 'price_asc' | 'price_desc' | 'discount_desc' | 'name'
  >('popular');

  useEffect(() => {
    setQuery(params.get('q') || '');
    setSelectedCategory(params.get('category') || 'all');
    setOnlyOffers(params.get('offer') === '1');
  }, [params]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      map.set(p.categoryId, (map.get(p.categoryId) || 0) + 1);
    }
    return map;
  }, [products]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const min = minPrice.trim() ? Number(minPrice) : null;
    const max = maxPrice.trim() ? Number(maxPrice) : null;

    const list = products.filter((p) => {
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
      if (onlyOffers && (p.discountPercent || 0) <= 0) return false;
      if (inStockOnly && p.stock <= 0) return false;

      const effective = getDiscountedPrice(p.sellingPrice, p.discountPercent || 0);
      if (min !== null && Number.isFinite(min) && effective < min) return false;
      if (max !== null && Number.isFinite(max) && effective > max) return false;

      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const aPrice = getDiscountedPrice(a.sellingPrice, a.discountPercent || 0);
      const bPrice = getDiscountedPrice(b.sellingPrice, b.discountPercent || 0);
      if (sortBy === 'price_asc') return aPrice - bPrice;
      if (sortBy === 'price_desc') return bPrice - aPrice;
      if (sortBy === 'discount_desc') {
        const diff = (b.discountPercent || 0) - (a.discountPercent || 0);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      }
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      const aScore = (a.isFeatured ? 2 : 0) + ((a.discountPercent || 0) > 0 ? 1 : 0);
      const bScore = (b.isFeatured ? 2 : 0) + ((b.discountPercent || 0) > 0 ? 1 : 0);
      if (bScore !== aScore) return bScore - aScore;
      return a.name.localeCompare(b.name);
    });
  }, [products, query, selectedCategory, onlyOffers, inStockOnly, minPrice, maxPrice, sortBy]);

  const hasActiveFilters = Boolean(
    query.trim() ||
      selectedCategory !== 'all' ||
      onlyOffers ||
      inStockOnly ||
      minPrice.trim() ||
      maxPrice.trim()
  );

  const resetFilters = () => {
    setQuery('');
    setSelectedCategory('all');
    setOnlyOffers(false);
    setInStockOnly(false);
    setMinPrice('');
    setMaxPrice('');
    setSortBy('popular');
    navigateTo('/shop', { replace: true });
  };

  return (
    <StorefrontLayout activeNav={onlyOffers ? 'offers' : 'shop'}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {/* Page Heading */}
        <div className="mb-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.08em] text-[#087A45]">
              {onlyOffers ? 'Weekly Specials' : 'Freshly Market'}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#17251D] tracking-tight mt-1">
              {onlyOffers ? 'Special Offers' : 'Shop All Groceries'}
            </h1>
          </div>
          <p className="text-sm text-[#475569] font-mono tabular-nums">
            Showing {filtered.length} of {products.length} products
          </p>
        </div>

        {/* Clean Horizontal Category Navigation Bar */}
        <nav
          aria-label="Product categories"
          className="flex items-center gap-2 overflow-x-auto pb-3 mb-6 scrollbar-none border-b border-[#E5E7EB]"
        >
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            aria-current={selectedCategory === 'all' ? 'true' : undefined}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ${
              selectedCategory === 'all'
                ? 'bg-[#087A45] text-white shadow-xs'
                : 'bg-white border border-[#E5E7EB] text-[#17251D] hover:border-[#087A45]/40 hover:text-[#087A45]'
            }`}
          >
            <span>All Categories</span>
            <span
              className={`font-mono tabular-nums text-[11px] ${
                selectedCategory === 'all' ? 'text-emerald-100' : 'text-[#64748B]'
              }`}
            >
              {products.length}
            </span>
          </button>

          {categories.map((cat) => {
            const active = selectedCategory === cat.id;
            const count = categoryCounts.get(cat.id) || 0;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                aria-current={active ? 'true' : undefined}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ${
                  active
                    ? 'bg-[#087A45] text-white shadow-xs'
                    : 'bg-white border border-[#E5E7EB] text-[#17251D] hover:border-[#087A45]/40 hover:text-[#087A45]'
                }`}
              >
                <span>{cat.name}</span>
                <span
                  className={`font-mono tabular-nums text-[11px] ${
                    active ? 'text-emerald-100' : 'text-[#64748B]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Search, Price Range & Sort Toolbar */}
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 mb-8 flex flex-col xl:flex-row xl:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products by name, category, or SKU..."
              aria-label="Search shop catalog"
              className="w-full pl-10 pr-9 py-2.5 text-sm bg-[#FAF9F5] border border-[#E5E7EB] rounded-xl text-[#17251D] placeholder:text-[#475569] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search query"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#475569] hover:text-[#17251D]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 text-xs text-[#475569]">
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <input
                type="number"
                min="0"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder={`Min ${sym}`}
                aria-label="Minimum price"
                className="w-24 px-2.5 py-2 text-xs font-mono border border-[#E5E7EB] rounded-xl bg-white text-[#17251D]"
              />
              <span>–</span>
              <input
                type="number"
                min="0"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder={`Max ${sym}`}
                aria-label="Maximum price"
                className="w-24 px-2.5 py-2 text-xs font-mono border border-[#E5E7EB] rounded-xl bg-white text-[#17251D]"
              />
            </div>

            <label
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer select-none transition-colors ${
                onlyOffers
                  ? 'border-[#087A45]/40 bg-[#E9F8EF] text-[#075B35]'
                  : 'border-[#E5E7EB] bg-white text-[#17251D] hover:border-[#087A45]/30'
              }`}
            >
              <input
                type="checkbox"
                checked={onlyOffers}
                onChange={(e) => setOnlyOffers(e.target.checked)}
                className="accent-[#087A45]"
              />
              On Offer
            </label>

            <label
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer select-none transition-colors ${
                inStockOnly
                  ? 'border-[#087A45]/40 bg-[#E9F8EF] text-[#075B35]'
                  : 'border-[#E5E7EB] bg-white text-[#17251D] hover:border-[#087A45]/30'
              }`}
            >
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="accent-[#087A45]"
              />
              In Stock
            </label>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort products"
              className="px-3 py-2 text-xs font-medium border border-[#E5E7EB] rounded-xl bg-white text-[#17251D] focus:outline-none focus:ring-2 focus:ring-[#087A45]/20"
            >
              <option value="popular">Sort: Featured</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="discount_desc">Highest Discount</option>
              <option value="name">Name: A to Z</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-[#475569] hover:text-[#17251D] hover:bg-[#FAF9F5] border border-transparent hover:border-[#E5E7EB] transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Product Grid */}
        {catalogLoading ? (
          <div className="grid grid-cols-1 min-[460px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <ShopProductSkeleton key={i} />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-12 text-center space-y-3">
            <p className="font-display text-lg font-semibold text-[#17251D]">
              No matching groceries found
            </p>
            <p className="text-sm text-[#475569]">
              Try clearing your filters or searching for another item.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-5 py-2.5 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-xs font-semibold transition-colors"
            >
              Reset All Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[460px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {filtered.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </StorefrontLayout>
  );
}
