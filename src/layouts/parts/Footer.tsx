import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Phone, MapPin, MessageCircle, ChevronDown, ChevronRight, Facebook, Instagram, Twitter } from 'lucide-react';

// ─── Navigation data ──────────────────────────────────────────────────────────

const SHOP_LINKS = [
  { label: 'Shop All',         href: '/shop',                  highlight: false },
  { label: 'Food & Groceries', href: '/shop/food-groceries',   highlight: false },
  { label: 'Beverages',        href: '/shop/beverages',        highlight: false },
  { label: 'Personal Care',    href: '/shop/personal-care',    highlight: false },
  { label: 'Household',        href: '/shop/household',        highlight: false },
  { label: 'Deals',            href: '/deals',                 highlight: true  },
  { label: 'New Arrivals',     href: '/new-arrivals',          highlight: false },
];

const CUSTOMER_LINKS = [
  { label: 'My Account',          href: '/account' },
  { label: 'My Orders',           href: '/account/orders' },
  { label: 'Wishlist',            href: '/account/wishlist' },
  { label: 'Contact Us',          href: '/contact' },
  { label: 'FAQ',                 href: '/faq' },
  { label: 'Shipping & Delivery', href: '/shipping' },
  { label: 'Returns & Refunds',   href: '/returns' },
];

const COMPANY_LINKS = [
  { label: 'About Us',               href: '/about' },
  { label: 'Privacy Policy',         href: '/privacy' },
  { label: 'Terms & Conditions',     href: '/terms' },
  { label: 'Shipping Policy',        href: '/shipping' },
  { label: 'Returns & Refund Policy', href: '/returns' },
  { label: 'Cookie Policy',          href: '/cookies' },
];

// ─── Column heading with red underline accent ─────────────────────────────────

function ColHeading({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-4">
      <h3 className="text-[11px] font-bold text-white uppercase tracking-widest mb-2">
        {children}
      </h3>
      <div className="h-0.5 w-8 bg-primary rounded-full" />
    </div>
  );
}

// ─── Link row with chevron ────────────────────────────────────────────────────

function FooterLink({ href, label, highlight = false }: { href: string; label: string; highlight?: boolean }) {
  return (
    <li>
      <Link
        to={href}
        className={`group flex items-center justify-between text-xs leading-relaxed transition ${
          highlight ? 'text-primary hover:text-primary/80' : 'text-white/60 hover:text-white'
        }`}
      >
        <span>{label}</span>
        <ChevronRight className="h-3 w-3 opacity-40 group-hover:opacity-80 flex-shrink-0 transition" />
      </Link>
    </li>
  );
}

// ─── Collapsible section (mobile) ────────────────────────────────────────────

function MobileSection({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-white/10">
      <button
        className="w-full flex items-center justify-between py-4 text-[11px] font-bold text-white uppercase tracking-widest"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        {title}
        <ChevronDown
          className={`h-4 w-4 text-white/50 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && <div className="pb-5">{children}</div>}
    </div>
  );
}

// ─── Footer ───────────────────────────────────────────────────────────────────

export default function Footer() {
  return (
    <footer className="bg-secondary text-white">

      {/* ── Main content ──────────────────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto px-6 lg:px-10 py-12">

        {/* ══ DESKTOP: 4-column grid ════════════════════════════════════════ */}
        <div className="hidden md:grid md:grid-cols-[1.4fr_1fr_1fr_1fr] gap-10 items-start">

          {/* ── Column 1 — Brand ─────────────────────────────────────────── */}
          <div>
            {/* Logo: icon badge + wordmark lockup matching reference */}
            <Link to="/" className="inline-flex items-center gap-3 mb-5" aria-label="KNB Marketplace home">
              <img
                src="/airo-assets/images/logo/horizontal"
                alt="KNB Marketplace"
                className="block h-auto max-h-10 w-auto object-contain"
                width={180}
                height={40}
              />
            </Link>

            <p className="text-xs text-white/60 leading-relaxed mb-5">
              Your trusted online destination for American groceries, beverages, personal care,
              household essentials, and more, delivered to your door.
            </p>

            <address className="not-italic space-y-2.5 text-xs text-white/60 mb-6">
              <div className="flex items-start gap-2">
                <MapPin className="h-3.5 w-3.5 mt-0.5 flex-shrink-0 text-primary" aria-hidden="true" />
                <span>Accra, Ghana</span>
              </div>
              <div className="flex items-start gap-2">
                <Phone className="h-3.5 w-3.5 mt-0.5 flex-shrink-0 text-primary" aria-hidden="true" />
                <div className="flex flex-col gap-0.5">
                  <a href="tel:+233553630737" className="hover:text-white transition">+233 55 363 0737</a>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <MessageCircle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0 text-primary" aria-hidden="true" />
                <a href="tel:+233303981258" className="hover:text-white transition">+233 30 398 1258</a>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 flex-shrink-0 text-primary" aria-hidden="true" />
                <a href="mailto:info@knbqt.com" className="hover:text-white transition">info@knbqt.com</a>
              </div>
            </address>

            {/* Social icons */}
            <div className="flex items-center gap-3">
              <a
                href="https://facebook.com"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook"
                className="flex items-center justify-center h-8 w-8 rounded-full border border-white/20 text-white/60 hover:text-white hover:border-white/50 transition"
              >
                <Facebook className="h-3.5 w-3.5" />
              </a>
              <a
                href="https://instagram.com"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                className="flex items-center justify-center h-8 w-8 rounded-full border border-white/20 text-white/60 hover:text-white hover:border-white/50 transition"
              >
                <Instagram className="h-3.5 w-3.5" />
              </a>
              <a
                href="https://twitter.com"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Twitter / X"
                className="flex items-center justify-center h-8 w-8 rounded-full border border-white/20 text-white/60 hover:text-white hover:border-white/50 transition"
              >
                <Twitter className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          {/* ── Column 2 — Shop ──────────────────────────────────────────── */}
          <div>
            <ColHeading>Shop</ColHeading>
            <ul className="space-y-2.5">
              {SHOP_LINKS.map((link) => (
                <FooterLink key={link.href + link.label} href={link.href} label={link.label} highlight={link.highlight} />
              ))}
            </ul>
          </div>

          {/* ── Column 3 — Customer Service ──────────────────────────────── */}
          <div>
            <ColHeading>Customer Service</ColHeading>
            <ul className="space-y-2.5">
              {CUSTOMER_LINKS.map((link) => (
                <FooterLink key={link.href + link.label} href={link.href} label={link.label} />
              ))}
            </ul>
          </div>

          {/* ── Column 4 — Company & Legal ───────────────────────────────── */}
          <div>
            <ColHeading>Company &amp; Legal</ColHeading>
            <ul className="space-y-2.5">
              {COMPANY_LINKS.map((link) => (
                <FooterLink key={link.href + link.label} href={link.href} label={link.label} />
              ))}
            </ul>
          </div>
        </div>

        {/* ══ MOBILE: brand block + collapsible sections ════════════════════ */}
        <div className="md:hidden">

          {/* Brand block — always visible */}
          <div className="mb-6">
            <Link to="/" className="inline-flex items-center gap-3 mb-4" aria-label="KNB Marketplace home">
              <img
                src="/airo-assets/images/logo/horizontal"
                alt="KNB Marketplace"
                className="block h-auto max-h-10 w-auto object-contain"
                width={160}
                height={40}
              />
            </Link>

            <p className="text-xs text-white/60 leading-relaxed mb-4">
              Your trusted online destination for American groceries, beverages, personal care,
              household essentials, and more, delivered to your door.
            </p>

            <address className="not-italic space-y-2 text-xs text-white/60 mb-5">
              <div className="flex items-start gap-2">
                <MapPin className="h-3.5 w-3.5 mt-0.5 flex-shrink-0 text-primary" aria-hidden="true" />
                <span>Accra, Ghana</span>
              </div>
              <div className="flex items-start gap-2">
                <Phone className="h-3.5 w-3.5 mt-0.5 flex-shrink-0 text-primary" aria-hidden="true" />
                <a href="tel:+233553630737" className="hover:text-white transition">+233 55 363 0737</a>
              </div>
              <div className="flex items-start gap-2">
                <MessageCircle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0 text-primary" aria-hidden="true" />
                <a href="tel:+233303981258" className="hover:text-white transition">+233 30 398 1258</a>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 flex-shrink-0 text-primary" aria-hidden="true" />
                <a href="mailto:info@knbqt.com" className="hover:text-white transition">info@knbqt.com</a>
              </div>
            </address>

            {/* Social icons */}
            <div className="flex items-center gap-3">
              <a
                href="https://facebook.com"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook"
                className="flex items-center justify-center h-8 w-8 rounded-full border border-white/20 text-white/60 hover:text-white hover:border-white/50 transition"
              >
                <Facebook className="h-3.5 w-3.5" />
              </a>
              <a
                href="https://instagram.com"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                className="flex items-center justify-center h-8 w-8 rounded-full border border-white/20 text-white/60 hover:text-white hover:border-white/50 transition"
              >
                <Instagram className="h-3.5 w-3.5" />
              </a>
              <a
                href="https://twitter.com"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Twitter / X"
                className="flex items-center justify-center h-8 w-8 rounded-full border border-white/20 text-white/60 hover:text-white hover:border-white/50 transition"
              >
                <Twitter className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          {/* Collapsible nav sections */}
          <MobileSection title="Shop">
            <ul className="space-y-3">
              {SHOP_LINKS.map((link) => (
                <FooterLink key={link.href + link.label} href={link.href} label={link.label} highlight={link.highlight} />
              ))}
            </ul>
          </MobileSection>

          <MobileSection title="Customer Service">
            <ul className="space-y-3">
              {CUSTOMER_LINKS.map((link) => (
                <FooterLink key={link.href + link.label} href={link.href} label={link.label} />
              ))}
            </ul>
          </MobileSection>

          <MobileSection title="Company & Legal">
            <ul className="space-y-3">
              {COMPANY_LINKS.map((link) => (
                <FooterLink key={link.href + link.label} href={link.href} label={link.label} />
              ))}
            </ul>
          </MobileSection>
        </div>
      </div>

      {/* ── Bottom bar ────────────────────────────────────────────────────── */}
      <div className="border-t border-white/10">
        <div className="max-w-6xl mx-auto px-6 lg:px-10 py-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p className="text-xs text-white/45">
            © {new Date().getFullYear()}{' '}
            <Link to="/" className="text-primary hover:text-primary/80 transition font-medium">
              KNB Marketplace
            </Link>
            . All rights reserved.
          </p>
          <nav aria-label="Legal links" className="flex items-center gap-1 text-xs text-white/45">
            <Link to="/privacy" className="hover:text-white/70 transition px-2">
              Privacy Policy
            </Link>
            <span className="text-white/20 select-none">|</span>
            <Link to="/terms" className="hover:text-white/70 transition px-2">
              Terms &amp; Conditions
            </Link>
          </nav>
        </div>
      </div>

    </footer>
  );
}
