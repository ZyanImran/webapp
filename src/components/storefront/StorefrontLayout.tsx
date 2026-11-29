import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Heart,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  ShoppingBag,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useStoreData } from '../../context/StoreDataContext';
import { navigateTo } from '../../lib/router';
import { ImageWithFallback } from '../ui/ImageWithFallback';

interface StorefrontLayoutProps {
  activeNav?: 'home' | 'shop' | 'categories' | 'offers' | 'about';
  children: React.ReactNode;
}

export function StorefrontLayout({ activeNav, children }: StorefrontLayoutProps) {
  const { user, profile, isStaff, logout } = useAuth();
  const { settings } = useStoreData();
  const { totalItemCount, wishlistIds } = useCart();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');

  const brandName =
    !settings.shopName || settings.shopName === 'Freshly Smart Grocery'
      ? 'Freshly Smart Groceries'
      : settings.shopName;

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    setSearchOpen(false);
    setMobileMenuOpen(false);
    navigateTo(q ? `/shop?q=${encodeURIComponent(q)}` : '/shop');
  };

  const navLinks: { id: StorefrontLayoutProps['activeNav']; label: string; action: () => void }[] = [
    { id: 'home', label: 'Home', action: () => navigateTo('/') },
    { id: 'shop', label: 'Shop', action: () => navigateTo('/shop') },
    {
      id: 'categories',
      label: 'Categories',
      action: () => {
        if (window.location.pathname === '/') {
          document.getElementById('browse-categories')?.scrollIntoView({ behavior: 'smooth' });
        } else {
          navigateTo('/');
          setTimeout(() => {
            document.getElementById('browse-categories')?.scrollIntoView({ behavior: 'smooth' });
          }, 120);
        }
      },
    },
    { id: 'offers', label: 'Offers', action: () => navigateTo('/shop?offer=1') },
    {
      id: 'about',
      label: 'About Us',
      action: () => {
        if (window.location.pathname === '/') {
          document.getElementById('why-shop-with-us')?.scrollIntoView({ behavior: 'smooth' });
        } else {
          navigateTo('/');
          setTimeout(() => {
            document.getElementById('why-shop-with-us')?.scrollIntoView({ behavior: 'smooth' });
          }, 120);
        }
      },
    },
  ];

  const wishlistCount = wishlistIds.length;

  return (
    <div className="min-h-screen bg-[#F5F3ED] text-[#17251D] flex flex-col">
      {/* Minimalist Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Left: Brand Identity */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-2 rounded-xl text-[#17251D] hover:bg-[#F5F3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A45]/40"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => navigateTo('/')}
              className="flex items-center gap-2.5 text-left min-w-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A45]/40 rounded-xl"
            >
              <ImageWithFallback
                src={settings.logoUrl}
                alt={brandName}
                className="w-9 h-9 rounded-xl object-cover border border-[#E5E7EB] shrink-0"
                fallbackClassName="w-9 h-9 rounded-xl bg-[#087A45] text-white flex items-center justify-center shrink-0"
              />
              <span className="font-display text-sm sm:text-base font-bold text-[#17251D] tracking-tight whitespace-nowrap truncate max-w-[165px] sm:max-w-none">
                {brandName}
              </span>
            </button>
          </div>

          {/* Center: Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 lg:gap-7" aria-label="Storefront navigation">
            {navLinks.map((item) => {
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.action}
                  className={`text-sm font-medium whitespace-nowrap shrink-0 transition-colors relative py-1 focus-visible:outline-none focus-visible:text-[#087A45] ${
                    active ? 'text-[#087A45] font-semibold' : 'text-[#17251D]/85 hover:text-[#087A45]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-0.5 h-0.5 bg-[#087A45] rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Search, Wishlist, Account, Cart */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Inline Desktop Search on xl+ */}
            <form onSubmit={handleSearchSubmit} className="hidden xl:flex items-center relative w-48">
              <Search className="w-3.5 h-3.5 text-[#475569] absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search groceries..."
                aria-label="Search groceries"
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-[#F5F3ED] border border-[#E5E7EB] rounded-xl text-[#17251D] placeholder:text-[#475569] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45] transition-colors"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="Clear search"
                  className="absolute right-2 text-[#475569] hover:text-[#17251D]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            {/* Expandable Search Toggle for < xl */}
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              className="xl:hidden w-9 h-9 rounded-xl border border-[#E5E7EB] bg-white hover:border-[#087A45]/40 text-[#17251D] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A45]/40"
              aria-label="Search groceries"
              aria-expanded={searchOpen}
              title="Search groceries"
            >
              {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>

            {isStaff && (
              <button
                type="button"
                onClick={() => navigateTo('/admin')}
                className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#087A45]/25 bg-[#E9F8EF] text-[#075B35] text-xs font-semibold hover:bg-[#087A45] hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Admin / POS
              </button>
            )}

            {/* Wishlist */}
            <button
              type="button"
              onClick={() => navigateTo('/wishlist')}
              className="relative w-9 h-9 rounded-xl border border-[#E5E7EB] bg-white hover:border-[#087A45]/40 text-[#17251D] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A45]/40 shrink-0"
              aria-label={`Wishlist (${wishlistCount} saved items)`}
              title="Saved Wishlist"
            >
              <Heart className={`w-4 h-4 ${wishlistCount > 0 ? 'text-[#087A45]' : ''}`} />
              {wishlistCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#087A45] text-white text-[10px] font-bold font-mono tabular-nums flex items-center justify-center ring-2 ring-white">
                  {wishlistCount > 99 ? '99+' : wishlistCount}
                </span>
              )}
            </button>

            {/* Account */}
            <button
              type="button"
              onClick={() => navigateTo(user && user.emailVerified ? '/account' : '/login')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-white hover:border-[#087A45]/40 text-xs font-medium text-[#17251D] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A45]/40"
              aria-label="Account"
            >
              <UserIcon className="w-4 h-4 text-[#087A45]" />
              <span className="hidden sm:inline max-w-[96px] truncate">
                {user && user.emailVerified
                  ? profile?.displayName?.split(' ')[0] || 'Account'
                  : 'Sign In'}
              </span>
            </button>

            {/* Shopping Cart */}
            <button
              type="button"
              onClick={() => navigateTo('/cart')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087A45]/40 focus-visible:ring-offset-1"
              aria-label={`Shopping cart with ${totalItemCount} items`}
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="hidden sm:inline">Cart</span>
              <span className="px-1.5 py-0.5 rounded-md bg-white/20 text-[11px] font-mono tabular-nums leading-none">
                {totalItemCount}
              </span>
            </button>
          </div>
        </div>

        {/* Expanding Search Bar for Mobile & Tablet */}
        {searchOpen && (
          <div className="xl:hidden border-t border-[#E5E7EB] bg-white px-4 sm:px-6 lg:px-8 py-3">
            <form onSubmit={handleSearchSubmit} className="max-w-2xl mx-auto flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search fresh vegetables, rice, cooking oil, dairy..."
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#F5F3ED] border border-[#E5E7EB] rounded-xl text-[#17251D] placeholder:text-[#475569] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#087A45]/20 focus:border-[#087A45]"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-[#087A45] hover:bg-[#075B35] text-white text-sm font-semibold whitespace-nowrap"
              >
                Search
              </button>
            </form>
          </div>
        )}
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-[#17251D]/45 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-80 max-w-[85vw] bg-white h-full flex flex-col justify-between p-5 shadow-2xl overflow-y-auto">
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-base text-[#17251D] truncate">
                  {brandName}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-2 rounded-lg text-[#475569] hover:bg-[#F5F3ED]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search groceries..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-[#F5F3ED] border border-[#E5E7EB] rounded-xl text-[#17251D]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-[#087A45] text-white text-xs font-semibold"
                >
                  Go
                </button>
              </form>

              <div className="space-y-1">
                {navLinks.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      item.action();
                    }}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium text-[#17251D] hover:bg-[#E9F8EF] hover:text-[#087A45]"
                  >
                    <span>{item.label}</span>
                    <ChevronRight className="w-4 h-4 text-[#475569]" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigateTo('/wishlist');
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium text-[#17251D] hover:bg-[#E9F8EF] hover:text-[#087A45]"
                >
                  <span>Saved Wishlist ({wishlistCount})</span>
                  <ChevronRight className="w-4 h-4 text-[#475569]" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigateTo(user && user.emailVerified ? '/orders' : '/login');
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium text-[#17251D] hover:bg-[#E9F8EF] hover:text-[#087A45]"
                >
                  <span>My Orders &amp; Account</span>
                  <ChevronRight className="w-4 h-4 text-[#475569]" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigateTo('/admin');
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium text-[#075B35] bg-[#E9F8EF]/80"
                >
                  <span>Staff &amp; Admin Portal</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {user && (
              <button
                type="button"
                onClick={async () => {
                  setMobileMenuOpen(false);
                  await logout();
                }}
                className="mt-6 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-red-200 text-red-700 text-sm font-semibold hover:bg-red-50"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Clean Minimalist Footer */}
      <footer className="bg-white border-t border-[#E5E7EB] mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-[#E5E7EB]">
            <div className="md:col-span-5 space-y-3">
              <div className="flex items-center gap-2.5">
                <ImageWithFallback
                  src={settings.logoUrl}
                  alt={brandName}
                  className="w-9 h-9 rounded-xl object-cover border border-[#E5E7EB]"
                  fallbackClassName="w-9 h-9 rounded-xl bg-[#087A45] text-white flex items-center justify-center"
                />
                <div>
                  <p className="font-display font-bold text-base text-[#17251D]">{brandName}</p>
                  <p className="text-xs text-[#475569]">Freshness at Your Doorstep</p>
                </div>
              </div>
              <p className="text-sm text-[#475569] max-w-sm leading-relaxed">
                Carefully sourced farm produce, daily pantry essentials, and chilled dairy delivered
                across Dhaka with transparent pricing and live shelf inventory.
              </p>
            </div>

            <div className="md:col-span-2 space-y-2.5 text-sm">
              <p className="font-display font-semibold text-[#17251D]">Shop</p>
              <ul className="space-y-2 text-[#475569]">
                <li>
                  <button type="button" onClick={() => navigateTo('/shop')} className="hover:text-[#087A45]">
                    All Groceries
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navigateTo('/shop?offer=1')} className="hover:text-[#087A45]">
                    Special Offers
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navigateTo('/wishlist')} className="hover:text-[#087A45]">
                    Saved Wishlist
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navigateTo('/cart')} className="hover:text-[#087A45]">
                    Shopping Cart
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-2 space-y-2.5 text-sm">
              <p className="font-display font-semibold text-[#17251D]">Customer</p>
              <ul className="space-y-2 text-[#475569]">
                <li>
                  <button type="button" onClick={() => navigateTo('/account')} className="hover:text-[#087A45]">
                    My Account
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navigateTo('/orders')} className="hover:text-[#087A45]">
                    Track Orders
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navigateTo('/admin')} className="hover:text-[#087A45]">
                    Staff / Admin POS
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-3 space-y-2.5 text-sm">
              <p className="font-display font-semibold text-[#17251D]">Store Contact</p>
              <p className="text-[#475569] leading-relaxed">{settings.shopAddress}</p>
              {settings.contactNumber && (
                <p className="font-mono text-xs text-[#17251D]">{settings.contactNumber}</p>
              )}
              {settings.email && <p className="text-xs text-[#475569]">{settings.email}</p>}
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#475569]">
            <p>© {new Date().getFullYear()} {brandName}. All rights reserved.</p>
            <p>Currency: {settings.currency || 'BDT'} ({settings.currencySymbol || '৳'}) · Cash on Delivery</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
