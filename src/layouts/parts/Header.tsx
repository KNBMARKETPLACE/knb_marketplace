import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingCart, Search, Menu, X, LogIn, Phone, Mail, Clock } from 'lucide-react';
import { useCart } from '@/lib/cart-store';
import CartDrawer from '@/components/cart/CartDrawer';

const NAV_LINKS = [
  { label: 'Shop',    href: '/shop' },
  { label: 'About',   href: '/about' },
  { label: 'Contact', href: '/contact' },
];

export default function Header() {
  const [mobileOpen, setMobileOpen]   = useState(false);
  const [searchOpen, setSearchOpen]   = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [cartOpen, setCartOpen]       = useState(false);
  const navigate = useNavigate();
  const { itemCount } = useCart();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/shop?q=${encodeURIComponent(searchQuery.trim())}`);
      setSearchOpen(false);
      setSearchQuery('');
    }
  };

  return (
    <>
    <header className="sticky top-0 z-50 w-full">

      {/* ══════════════════════════════════════════════════════════════════
          TOP CONTACT BAR — slim dark navy strip
      ══════════════════════════════════════════════════════════════════ */}
      <div className="bg-secondary border-b border-white/10">
        <div className="max-w-7xl mx-auto px-6 lg:px-10">

          {/* Desktop: phones left · email + hours right */}
          <div className="hidden sm:flex items-center justify-between h-9">
            <div className="flex items-center gap-5">
              <a
                href="tel:+233553630737"
                className="flex items-center gap-1.5 text-xs text-white/60 hover:text-white transition"
              >
                <Phone className="h-3 w-3 flex-shrink-0" />
                +233 55 363 0737
              </a>
              <span className="text-white/20 select-none">|</span>
              <a
                href="tel:+233303981258"
                className="text-xs text-white/60 hover:text-white transition"
              >
                +233 30 398 1258
              </a>
            </div>
            <div className="flex items-center gap-5">
              <a
                href="mailto:info@knbqt.com"
                className="flex items-center gap-1.5 text-xs text-white/60 hover:text-white transition"
              >
                <Mail className="h-3 w-3 flex-shrink-0" />
                info@knbqt.com
              </a>
              <span className="text-white/20 select-none">|</span>
              <span className="flex items-center gap-1.5 text-xs text-white/45">
                <Clock className="h-3 w-3 flex-shrink-0" />
                Mon – Sat: 8am – 6pm
              </span>
            </div>
          </div>

          {/* Mobile: centred compact row */}
          <div className="flex sm:hidden items-center justify-center gap-3 h-7">
            <a
              href="tel:+233553630737"
              className="flex items-center gap-1 text-[10px] text-white/60 hover:text-white transition"
            >
              <Phone className="h-2.5 w-2.5 flex-shrink-0" />
              +233 55 363 0737
            </a>
            <span className="text-white/20 text-[10px] select-none">·</span>
            <a
              href="mailto:info@knbqt.com"
              className="flex items-center gap-1 text-[10px] text-white/60 hover:text-white transition"
            >
              <Mail className="h-2.5 w-2.5 flex-shrink-0" />
              info@knbqt.com
            </a>
          </div>

        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          MAIN RED HEADER — tall, bold, spacious
      ══════════════════════════════════════════════════════════════════ */}
      <div className="bg-primary shadow-lg">
        <div className="max-w-7xl mx-auto px-6 lg:px-10">

          {/* ── Primary row ─────────────────────────────────────────────── */}
          <div className="flex items-center h-24 gap-8">

            {/* Logo — far left, original asset, proportional scale only */}
            <Link
              to="/"
              className="flex-shrink-0 flex items-center"
              aria-label="KNB Marketplace home"
            >
              <img
                src="/airo-assets/images/logo/horizontal"
                alt="KNB Marketplace"
                className="block h-auto max-h-16 md:max-h-20 w-auto object-contain"
                width={280}
                height={80}
              />
            </Link>

            {/* Centre nav — desktop */}
            <nav
              aria-label="Main navigation"
              className="hidden md:flex flex-1 items-center justify-center gap-10"
            >
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  to={link.href}
                  className="text-[15px] font-semibold text-white/90 hover:text-white tracking-wide transition whitespace-nowrap"
                >
                  {link.label}
                </Link>
              ))}
            </nav>

            {/* Right controls — desktop */}
            <div className="hidden md:flex items-center gap-3 ml-auto">

              {/* Search toggle */}
              <button
                onClick={() => setSearchOpen(!searchOpen)}
                className="flex items-center justify-center h-10 w-10 rounded-full text-white hover:bg-white/15 transition"
                aria-label={searchOpen ? 'Close search' : 'Open search'}
                aria-expanded={searchOpen}
              >
                {searchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
              </button>

              {/* Cart */}
              <button
                onClick={() => setCartOpen(true)}
                className="relative flex items-center justify-center h-10 w-10 rounded-full text-white hover:bg-white/15 transition"
                aria-label={`Shopping cart, ${itemCount} item${itemCount !== 1 ? 's' : ''}`}
              >
                <ShoppingCart className="h-5 w-5" />
                {itemCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 h-[18px] min-w-[18px] px-0.5 rounded-full bg-white text-primary text-[10px] font-bold flex items-center justify-center leading-none shadow-sm">
                    {itemCount > 99 ? '99+' : itemCount}
                  </span>
                )}
              </button>

              {/* Login */}
              <Link
                to="/account"
                className="flex items-center justify-center h-10 w-10 rounded-full text-white hover:bg-white/15 transition"
                aria-label="Sign in"
              >
                <LogIn className="h-5 w-5" />
              </Link>

              {/* Shop Now pill — prominent CTA */}
              <Link
                to="/shop"
                className="ml-1 inline-flex items-center px-6 py-2.5 rounded-full bg-white text-primary text-sm font-bold hover:bg-white/90 active:scale-95 transition whitespace-nowrap shadow-md"
              >
                Shop Now
              </Link>
            </div>

            {/* Mobile: cart + hamburger */}
            <div className="flex md:hidden items-center gap-2 ml-auto">
              <button
                onClick={() => setCartOpen(true)}
                className="relative flex items-center justify-center h-10 w-10 rounded-full text-white hover:bg-white/15 transition"
                aria-label={`Shopping cart, ${itemCount} item${itemCount !== 1 ? 's' : ''}`}
              >
                <ShoppingCart className="h-5 w-5" />
                {itemCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 h-[18px] min-w-[18px] px-0.5 rounded-full bg-white text-primary text-[10px] font-bold flex items-center justify-center leading-none shadow-sm">
                    {itemCount > 99 ? '99+' : itemCount}
                  </span>
                )}
              </button>
              <button
                className="flex items-center justify-center h-10 w-10 rounded-full text-white hover:bg-white/15 transition"
                onClick={() => setMobileOpen(!mobileOpen)}
                aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={mobileOpen}
              >
                {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
              </button>
            </div>
          </div>

          {/* ── Inline search bar — slides open below the header row ────── */}
          {searchOpen && (
            <div className="hidden md:block pb-4 pt-1">
              <form onSubmit={handleSearch}>
                <div className="relative max-w-2xl mx-auto">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-white/50 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search for products, brands, categories…"
                    autoFocus
                    className="w-full h-11 pl-11 pr-14 rounded-full border border-white/25 bg-white/15 text-white placeholder:text-white/50 text-sm focus:outline-none focus:bg-white/25 focus:border-white/40 transition"
                    aria-label="Search products"
                  />
                  <button
                    type="submit"
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-7 px-4 rounded-full bg-white text-primary text-xs font-bold hover:bg-white/90 transition"
                    aria-label="Submit search"
                  >
                    Go
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* ── Mobile menu ───────────────────────────────────────────────── */}
        {mobileOpen && (
          <nav aria-label="Mobile navigation" className="md:hidden border-t border-white/20">

            {/* Mobile search */}
            <div className="px-5 py-3">
              <form onSubmit={handleSearch}>
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-white/50 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search products…"
                    className="w-full h-10 pl-10 pr-4 rounded-full bg-white/20 text-white placeholder:text-white/55 text-sm focus:outline-none focus:bg-white/30 transition"
                    aria-label="Search products"
                  />
                </div>
              </form>
            </div>

            <ul className="divide-y divide-white/10 pb-3">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    to={link.href}
                    className="flex items-center px-6 py-4 text-sm font-semibold text-white hover:bg-white/10 transition"
                    onClick={() => setMobileOpen(false)}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  to="/account"
                  className="flex items-center gap-2.5 px-6 py-4 text-sm font-semibold text-white hover:bg-white/10 transition"
                  onClick={() => setMobileOpen(false)}
                >
                  <LogIn className="h-4 w-4" />
                  Sign In / My Account
                </Link>
              </li>
              <li className="px-5 py-3">
                <Link
                  to="/shop"
                  className="flex items-center justify-center w-full py-3 rounded-full bg-white text-primary text-sm font-bold hover:bg-white/90 transition shadow-sm"
                  onClick={() => setMobileOpen(false)}
                >
                  Shop Now
                </Link>
              </li>
            </ul>
          </nav>
        )}
      </div>

    </header>

    <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
    </>
  );
}
