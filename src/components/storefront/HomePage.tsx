import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Leaf,
  Mail,
  ShieldCheck,
  Sparkles,
  Truck,
} from 'lucide-react';
import { useStoreData } from '../../context/StoreDataContext';
import { useToast } from '../../context/ToastContext';
import { extractErrorMessage } from '../../lib/firebase';
import { formatCurrency } from '../../lib/format';
import { navigateTo } from '../../lib/router';
import { subscribeNewsletterDoc } from '../../services/firestoreService';
import { ImageWithFallback } from '../ui/ImageWithFallback';
import { ProductCard } from './ProductCard';
import { StorefrontLayout } from './StorefrontLayout';

const TESTIMONIALS = [
  {
    name: 'Nusrat Jahan',
    area: 'Dhanmondi, Dhaka',
    quote:
      'Produce arrives crisp and properly weighed every morning. Ordering takes less than two minutes and Cash on Delivery is effortless.',
  },
  {
    name: 'Tanvir Ahmed',
    area: 'Banani, Dhaka',
    quote:
      'Finally an online grocery store where stock levels match what is actually on the shelf. Our weekly rice, lentils, and eggs never miss a beat.',
  },
  {
    name: 'Sadia Chowdhury',
    area: 'Uttara, Dhaka',
    quote:
      'Clean packaging, transparent discounts, and live status updates from packing right to our doorstep.',
  },
];

function ProductCardSkeleton() {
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

export function HomePage() {
  const { categories, products, catalogLoading, settings } = useStoreData();
  const { notify } = useToast();
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [subscribing, setSubscribing] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  const sym = settings.currencySymbol || '৳';
  const freeThreshold = Number(settings.freeDeliveryThreshold ?? 1500);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      map.set(p.categoryId, (map.get(p.categoryId) || 0) + 1);
    }
    return map;
  }, [products]);

  const curatedProducts = useMemo(() => {
    const scoped =
      selectedCategoryId === 'all'
        ? products
        : products.filter((p) => p.categoryId === selectedCategoryId);
    const featured = scoped.filter((p) => p.isFeatured && p.stock > 0);
    const rest = scoped.filter((p) => !p.isFeatured && p.stock > 0);
    const out = scoped.filter((p) => p.stock <= 0);
    return [...featured, ...rest, ...out].slice(0, 8);
  }, [products, selectedCategoryId]);

  const specialOffers = useMemo(() => {
    return products
      .filter((p) => (p.discountPercent || 0) > 0)
      .sort((a, b) => (b.discountPercent || 0) - (a.discountPercent || 0))
      .slice(0, 4);
  }, [products]);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;
    setSubscribing(true);
    try {
      await subscribeNewsletterDoc(newsletterEmail);
      setSubscribed(true);
      setNewsletterEmail('');
      notify('success', 'Subscribed', 'You will receive weekly fresh harvest alerts and offers.');
    } catch (err) {
      notify('error', 'Could not subscribe', extractErrorMessage(err));
    } finally {
      setSubscribing(false);
    }
  };

  return (
    <StorefrontLayout activeNav="home">
      {/* Editorial Apple-Inspired Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 sm:pt-10 sm:pb-16">
        <div className="bg-white border border-[#E5E7EB] rounded-3xl overflow-hidden shadow-[0_18px_50px_rgba(23,37,29,0.05)] grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-7 sm:p-12 lg:p-16 flex flex-col justify-center">
            <p className="text-xs font-semibold tracking-[0.08em] text-[#087A45]">
              Freshly Smart Groceries · Daily Harvest
            </p>
            <h1 className="font-display text-3xl sm:text-5xl lg:text-[52px] font-bold text-[#17251D] tracking-tight leading-[1.08] mt-3 text-balance">
              Freshness, delivered to your door.
            </h1>
            <p className="text-base sm:text-lg text-[#475569] mt-4 max-w-xl leading-relaxed">
              Handpicked farm produce, pantry staples, and chilled dairy synced directly with our
              store shelves. Free delivery on orders above {formatCurrency(freeThreshold, sym)}.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => navigateTo('/shop')}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A45]/40 focus-visible:ring-offset-2"
              >
                Shop Now
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  document.getElementById('browse-categories')?.scrollIntoView({ behavior: 'smooth' })
                }
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#FAF9F5] hover:bg-[#E9F8EF] text-[#17251D] text-sm font-semibold border border-[#E5E7EB] transition-colors"
              >
                Explore Categories
              </button>
            </div>

            <div className="mt-10 pt-7 border-t border-[#E5E7EB] grid grid-cols-3 gap-4 max-w-md text-xs">
              <div>
                <p className="font-display text-lg font-bold text-[#17251D] font-mono tabular-nums">
                  {products.length || '—'}
                </p>
                <p className="text-[#475569] mt-0.5">Live store items</p>
              </div>
              <div>
                <p className="font-display text-lg font-bold text-[#087A45]">Same Day</p>
                <p className="text-[#475569] mt-0.5">Doorstep dispatch</p>
              </div>
              <div>
                <p className="font-display text-lg font-bold text-[#17251D]">COD</p>
                <p className="text-[#475569] mt-0.5">Pay on delivery</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[260px] sm:min-h-[340px] lg:min-h-[460px] bg-[#E9F8EF]">
            <img
              src="/src/assets/images/fresh_produce_pack_1795655564755.jpg"
              alt="Fresh harvest produce selection"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Horizontal Category Navigation + Interactive Product Grid */}
      <section
        id="browse-categories"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10"
      >
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-semibold tracking-[0.08em] text-[#087A45]">
              Our Fresh Picks
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#17251D] tracking-tight mt-1">
              Shop Fresh Groceries
            </h2>
          </div>
          <button
            type="button"
            onClick={() =>
              navigateTo(
                selectedCategoryId === 'all'
                  ? '/shop'
                  : `/shop?category=${encodeURIComponent(selectedCategoryId)}`
              )
            }
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#087A45] hover:text-[#075B35] whitespace-nowrap"
          >
            View Full Catalog
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Clean Horizontal Category Navigation Bar */}
        <div
          className="flex items-center gap-2 overflow-x-auto pb-3 mb-7 scrollbar-none border-b border-[#E5E7EB]"
          role="tablist"
          aria-label="Filter groceries by category"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategoryId === 'all'}
            onClick={() => setSelectedCategoryId('all')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ${
              selectedCategoryId === 'all'
                ? 'bg-[#087A45] text-white shadow-xs'
                : 'bg-white border border-[#E5E7EB] text-[#17251D] hover:border-[#087A45]/40 hover:text-[#087A45]'
            }`}
          >
            <span>All Groceries</span>
            <span
              className={`font-mono tabular-nums text-[11px] ${
                selectedCategoryId === 'all' ? 'text-emerald-100' : 'text-[#64748B]'
              }`}
            >
              {products.length}
            </span>
          </button>

          {categories.map((cat) => {
            const count = categoryCounts.get(cat.id) || 0;
            const active = selectedCategoryId === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategoryId(cat.id)}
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
        </div>

        {/* Curated / Category Filtered Product Grid */}
        {catalogLoading ? (
          <div className="grid grid-cols-1 min-[460px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        ) : curatedProducts.length === 0 ? (
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center space-y-3">
            <p className="text-sm text-[#475569]">
              {products.length === 0
                ? 'No products have been published to the storefront yet.'
                : 'No products found in this category yet.'}
            </p>
            {products.length === 0 ? (
              <button
                type="button"
                onClick={() => navigateTo('/admin')}
                className="px-4 py-2 rounded-xl bg-[#087A45] text-white text-xs font-semibold"
              >
                Sign in as Staff to Add Catalog
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                className="px-4 py-2 rounded-xl bg-[#087A45] text-white text-xs font-semibold"
              >
                Show All Groceries
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[460px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {curatedProducts.map((prod) => (
              <ProductCard key={prod.id} product={prod} />
            ))}
          </div>
        )}
      </section>

      {/* Featured Categories Cards */}
      {categories.length > 0 && (
        <section
          id="featured-categories"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12"
        >
          <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
            <div>
              <p className="text-xs font-semibold tracking-[0.08em] text-[#087A45]">
                Shop by Aisle
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#17251D] tracking-tight mt-1">
                Featured Aisles
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('/shop')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#087A45] hover:text-[#075B35]"
            >
              Browse All Aisles
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
            {categories.slice(0, 8).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => navigateTo(`/shop?category=${encodeURIComponent(cat.id)}`)}
                className="group bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#087A45]/40 hover:shadow-[0_12px_28px_rgba(23,37,29,0.06)]"
              >
                <div className="aspect-[4/3] bg-[#FAF9F5] border-b border-[#E5E7EB]/60 p-3 flex items-center justify-center overflow-hidden">
                  <ImageWithFallback
                    src={cat.imageUrl}
                    alt={cat.name}
                    className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-105"
                    fallbackClassName="w-full h-full rounded-xl bg-[#E9F8EF] text-[#087A45] flex items-center justify-center"
                    iconClassName="w-8 h-8 opacity-75"
                  />
                </div>
                <div className="p-4">
                  <h3 className="font-display text-sm sm:text-base font-semibold text-[#17251D] group-hover:text-[#087A45] transition-colors truncate">
                    {cat.name}
                  </h3>
                  <p className="text-xs text-[#475569] mt-1 font-mono tabular-nums">
                    {categoryCounts.get(cat.id) || 0} items available
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Special Offers */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <div className="bg-white border border-[#E5E7EB] rounded-3xl p-6 sm:p-10">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
            <div>
              <p className="text-xs font-semibold tracking-[0.08em] text-[#087A45]">
                Weekly Savings
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#17251D] tracking-tight mt-1">
                Special Offers
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('/shop?offer=1')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#087A45] hover:text-[#075B35]"
            >
              See All Offers
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {specialOffers.length > 0 ? (
            <div className="grid grid-cols-1 min-[460px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              {specialOffers.map((prod) => (
                <ProductCard key={prod.id} product={prod} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#FAF9F5] border border-[#E5E7EB] p-8 flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <h3 className="font-display text-xl font-bold text-[#17251D]">
                  Complimentary Delivery on Orders Above {formatCurrency(freeThreshold, sym)}
                </h3>
                <p className="text-sm text-[#475569]">
                  Stock up on grains, cooking oil, dairy, and fresh vegetables in one order and
                  enjoy zero delivery fees straight to your door.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateTo('/shop')}
                className="px-5 py-3 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-sm font-semibold whitespace-nowrap shrink-0"
              >
                Start Shopping
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Why Shop With Us */}
      <section
        id="why-shop-with-us"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12"
      >
        <div className="text-center max-w-2xl mx-auto mb-10">
          <p className="text-xs font-semibold tracking-[0.08em] text-[#087A45]">
            Our Standard
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#17251D] tracking-tight mt-1">
            Why Shop With Us
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              icon: Leaf,
              title: 'Fresh Products',
              desc: 'Daily morning restocks of vegetables, fruits, dairy, and pantry essentials.',
            },
            {
              icon: ShieldCheck,
              title: 'Quality Assurance',
              desc: 'Every item is quality-checked and weighed accurately prior to dispatch.',
            },
            {
              icon: Sparkles,
              title: 'Convenient Shopping',
              desc: 'Real-time store inventory, saved wishlists, and quick one-tap cart updates.',
            },
            {
              icon: Truck,
              title: 'Reliable Service',
              desc: 'Live order tracking from confirmation to doorstep Cash on Delivery.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-3"
              >
                <div className="w-10 h-10 rounded-xl bg-[#E9F8EF] text-[#087A45] flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-bold text-[#17251D]">{feat.title}</h3>
                <p className="text-sm text-[#475569] leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Customer Testimonials */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {TESTIMONIALS.map((t) => (
            <blockquote
              key={t.name}
              className="bg-white border border-[#E5E7EB] rounded-2xl p-6 flex flex-col justify-between gap-4"
            >
              <p className="text-sm text-[#17251D] leading-relaxed">“{t.quote}”</p>
              <footer className="pt-3 border-t border-[#E5E7EB]">
                <p className="font-display text-sm font-semibold text-[#17251D]">{t.name}</p>
                <p className="text-xs text-[#475569]">{t.area}</p>
              </footer>
            </blockquote>
          ))}
        </div>
      </section>

      {/* Newsletter Signup */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        <div className="bg-[#087A45] text-white rounded-3xl p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-lg">
            <div className="inline-flex items-center gap-2 text-emerald-100 text-xs font-semibold tracking-wide">
              <Mail className="w-4 h-4" />
              Weekly Harvest Notes
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-2 text-balance">
              Get fresh arrivals &amp; weekly savings first.
            </h2>
            <p className="text-sm text-emerald-50/90 mt-2">
              Join neighborhood shoppers receiving curated produce updates and seasonal discounts.
            </p>
          </div>

          {subscribed ? (
            <div className="inline-flex items-center gap-2.5 px-5 py-3.5 rounded-xl bg-white/15 border border-white/25 text-sm font-medium">
              <CheckCircle2 className="w-5 h-5 text-emerald-200" />
              Subscribed! Watch your inbox for our next harvest dispatch.
            </div>
          ) : (
            <form onSubmit={handleSubscribe} className="flex flex-col sm:flex-row gap-3 w-full max-w-md">
              <input
                type="email"
                required
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="you@example.com"
                aria-label="Email address for newsletter"
                className="flex-1 px-4 py-3 rounded-xl bg-white text-[#17251D] text-sm placeholder:text-[#475569] focus:outline-none focus:ring-2 focus:ring-white/40"
              />
              <button
                type="submit"
                disabled={subscribing}
                className="px-5 py-3 rounded-xl bg-[#17251D] hover:bg-black disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap transition-colors"
              >
                {subscribing ? 'Subscribing...' : 'Subscribe'}
              </button>
            </form>
          )}
        </div>
      </section>
    </StorefrontLayout>
  );
}
