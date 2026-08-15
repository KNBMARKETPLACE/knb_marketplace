import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from '@dr.pogodin/react-helmet';
import { motion } from 'motion/react';
import Autoplay from 'embla-carousel-autoplay';
import { Carousel, CarouselContent, CarouselItem } from '@/components/ui/carousel';
import {
  ShieldCheck,
  Truck,
  Lock,
  RefreshCw,
  ArrowRight,
  ShoppingCart,
  Tag,
  Zap,
  MessageCircle,
} from 'lucide-react';
import { home } from 'virtual:content';

// ─── Animation ───────────────────────────────────────────────────────────────

const fadeUp = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' as const } },
} as const;

const stagger = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08 } },
} as const;

// ─── Static asset maps (not content — these are media slot paths) ─────────────

const PROMO_IMAGES: Record<string, string> = {
  pb1: '/airo-assets/images/pages/home/promo-banner-1',
  pb2: '/airo-assets/images/pages/home/promo-banner-2',
  pb3: '/airo-assets/images/pages/home/promo-banner-3',
};

const CAT_IMAGES: Record<string, string> = {
  'cat-1': '/airo-assets/images/categories/food-groceries',
  'cat-2': '/airo-assets/images/categories/household',
  'cat-3': '/airo-assets/images/pages/home/promo-banner-2',
  'cat-4': '/airo-assets/images/categories/personal-care',
  'cat-5': '/airo-assets/images/products/dove-body-wash',
  'cat-6': '/airo-assets/images/categories/household',
};

const DEAL_IMAGES: Record<string, string> = {
  'deal-1': '/airo-assets/images/products/tide-detergent',
  'deal-2': '/airo-assets/images/products/dove-body-wash',
  'deal-3': '/airo-assets/images/products/quaker-oats',
  'deal-4': '/airo-assets/images/products/campbell-soup',
  'deal-5': '/airo-assets/images/products/quaker-oats',
  'deal-6': '/airo-assets/images/products/heinz-ketchup',
};

const BADGE_CLASSES: Record<string, string> = {
  red: 'bg-red-600 text-white',
  amber: 'bg-amber-500 text-white',
  green: 'bg-emerald-600 text-white',
  blue: 'bg-blue-600 text-white',
};

// ─── Page ────────────────────────────────────────────────────────────────────

export default function HomePage() {
  const autoplay = useRef(Autoplay({ delay: 4500, stopOnInteraction: false }));
  const site = 'https://knbmarketplace.com';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${site}/#website`, name: 'KNB Marketplace', url: `${site}/` },
      {
        '@type': 'Organization',
        '@id': `${site}/#organization`,
        name: 'KNB Marketplace',
        url: `${site}/`,
        description: "Ghana's online retailer for authentic American groceries and consumer products.",
        address: { '@type': 'PostalAddress', addressCountry: 'GH', addressLocality: 'Accra' },
      },
      {
        '@type': 'WebPage',
        '@id': `${site}/#webpage`,
        url: `${site}/`,
        name: 'KNB Marketplace — Authentic American Groceries Delivered in Ghana',
        isPartOf: { '@id': `${site}/#website` },
        about: { '@id': `${site}/#organization` },
        datePublished: '2025-11-17',
        dateModified: '2026-08-14',
      },
    ],
  };

  return (
    <>
      <Helmet>
        <title>KNB Marketplace — Authentic American Groceries Delivered in Ghana</title>
        <meta
          name="description"
          content="Shop authentic American groceries, beverages, personal care and household products online. Fast delivery across Ghana."
        />
        <link rel="canonical" href={`${site}/`} />
        <meta property="og:title" content="KNB Marketplace — Authentic American Groceries Delivered in Ghana" />
        <meta property="og:description" content="Shop authentic American groceries, beverages, personal care and household products online. Fast delivery across Ghana." />
        <meta property="og:type" content="website" />
        <meta property="og:url" content={`${site}/`} />
        <meta property="og:image" content={`${site}/og-image.jpg`} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="KNB Marketplace — Authentic American Groceries Delivered in Ghana" />
        <meta name="twitter:description" content="Shop authentic American groceries, beverages, personal care and household products online. Fast delivery across Ghana." />
        <meta name="twitter:image" content={`${site}/og-image.jpg`} />
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>

      <main>
        {/* Visually-hidden h1 for SEO — carousel slides use h2 */}
        <h1 className="sr-only">KNB Marketplace — Authentic American Groceries Delivered in Ghana</h1>

        {/* ── 1. HERO CAROUSEL ────────────────────────────────────────────── */}
        <section aria-roledescription="carousel" aria-label="Promotional banners">
          <Carousel opts={{ loop: true }} plugins={[autoplay.current]}>
            <CarouselContent>
              {home.promoBanners.map((banner) => (
                <CarouselItem key={banner.id}>
                  <div className="relative h-[340px] sm:h-[420px] lg:h-[480px] overflow-hidden bg-secondary">
                    <img
                      src={PROMO_IMAGES[banner.id] ?? '/airo-assets/images/pages/home/hero'}
                      alt=""
                      aria-hidden="true"
                      className="absolute inset-0 w-full h-full object-cover opacity-30"
                      loading={banner.id === 'pb1' ? 'eager' : 'lazy'}
                      fetchPriority={banner.id === 'pb1' ? 'high' : 'auto'}
                      width={1200}
                      height={480}
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-secondary/95 via-secondary/70 to-secondary/20 pointer-events-none" />

                    <div className="relative h-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center">
                      <div className="max-w-xl">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full mb-4 uppercase tracking-wide ${
                            banner.tagColor === 'red'
                              ? 'bg-primary text-primary-foreground'
                              : banner.tagColor === 'green'
                              ? 'bg-emerald-500 text-white'
                              : 'bg-amber-500 text-white'
                          }`}
                        >
                          <Zap className="h-3 w-3" />
                          <span>{banner.tag}</span>
                        </span>

                        <div className="mb-3">
                          <span className="text-primary font-black text-4xl sm:text-5xl lg:text-6xl leading-none">
                            {banner.discount}
                          </span>
                        </div>

                        <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-white leading-tight mb-3">
                          {banner.headline}
                        </h2>
                        <p className="text-white/70 text-sm sm:text-base mb-6 max-w-md">
                          {banner.subtext}
                        </p>
                        <Link
                          to="/deals"
                          className="inline-flex items-center gap-2 bg-primary text-primary-foreground font-semibold px-6 py-3 rounded-md hover:bg-primary/90 transition text-sm"
                        >
                          <span>{banner.cta}</span>
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                      </div>
                    </div>
                  </div>
                </CarouselItem>
              ))}
            </CarouselContent>
          </Carousel>
        </section>

        {/* ── 2. STATS BAR ────────────────────────────────────────────────── */}
        <section className="bg-secondary border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <ul className="flex flex-wrap items-center justify-center gap-6 sm:gap-12">
              {home.stats.map((stat) => (
                <li key={stat.id} className="flex items-center gap-2 text-white/80">
                  <span className="text-lg font-black text-primary">{stat.value}</span>
                  <span className="text-sm font-medium">{stat.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── 3. FREE DELIVERY BANNER ─────────────────────────────────────── */}
        <section className="bg-primary">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4 text-center">
            <div className="flex items-center gap-2 text-primary-foreground font-semibold text-sm">
              <Truck className="h-4 w-4 flex-shrink-0" />
              <span>
                <span>{home.freeDelivery.text} </span>
                <span className="font-black">{home.freeDelivery.threshold}</span>
              </span>
            </div>
            <Link
              to="/shop"
              className="inline-flex items-center gap-1 text-primary-foreground font-bold text-sm underline underline-offset-2 hover:no-underline transition"
            >
              <span>{home.freeDelivery.cta}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        {/* ── 4. CATEGORIES ───────────────────────────────────────────────── */}
        <section className="bg-muted py-12 sm:py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between mb-8">
              <div>
                <p className="text-xs font-semibold text-primary uppercase tracking-widest mb-1">
                  {home.categories.subheading}
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold text-foreground">{home.categories.heading}</h2>
              </div>
              <Link to="/shop" className="hidden sm:flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                View all <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <motion.div
              variants={stagger}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: '-60px' }}
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4"
            >
              {home.categories.items.map((cat) => (
                <motion.div key={cat.id} variants={fadeUp}>
                  <Link
                    to={
                      cat.id === 'cat-1' ? '/shop/food-groceries'
                      : cat.id === 'cat-2' ? '/shop/household'
                      : cat.id === 'cat-3' ? '/new-arrivals'
                      : cat.id === 'cat-4' ? '/shop/personal-care'
                      : cat.id === 'cat-5' ? '/shop/health'
                      : '/shop/household'
                    }
                    className="group relative block bg-card rounded-xl border border-border overflow-hidden hover:shadow-lg transition-shadow"
                  >
                    <div className="aspect-square overflow-hidden">
                      <img
                        src={CAT_IMAGES[cat.id] ?? '/airo-assets/images/pages/home/hero'}
                        alt={cat.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 opacity-90"
                        loading="lazy"
                        width={200}
                        height={200}
                      />
                    </div>
                    <div className="absolute inset-0 bg-gradient-to-t from-secondary/85 via-secondary/20 to-transparent pointer-events-none" />
                    {cat.badge ? (
                      <span className="absolute top-2 left-2 bg-primary text-primary-foreground text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wide">
                        {cat.badge}
                      </span>
                    ) : null}
                    <div className="absolute bottom-0 left-0 right-0 p-3">
                      <p className="font-semibold text-white text-xs sm:text-sm leading-tight">{cat.name}</p>
                      <p className="text-white/70 text-[10px] sm:text-xs leading-snug mt-0.5 hidden sm:block">{cat.description}</p>
                    </div>
                  </Link>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* ── 5. DEALS ────────────────────────────────────────────────────── */}
        <section className="bg-background py-12 sm:py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between mb-2">
              <div className="flex items-center gap-3">
                <div className="h-8 w-1 bg-primary rounded-full" />
                <div>
                  <div className="flex items-center gap-2">
                    <Tag className="h-5 w-5 text-primary" />
                    <h2 className="text-2xl sm:text-3xl font-bold text-foreground">{home.deals.heading}</h2>
                  </div>
                </div>
              </div>
              <Link to="/deals" className="hidden sm:flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                All deals <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <p className="text-sm text-muted-foreground mb-1 ml-4">{home.deals.subtext}</p>
            <p className="text-xs text-muted-foreground mb-6 ml-4 italic">{home.deals.note}</p>

            <motion.div
              variants={stagger}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: '-60px' }}
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4"
            >
              {home.deals.items.map((item) => (
                <motion.div
                  key={item.id}
                  variants={fadeUp}
                  whileHover={{ y: -3 }}
                  className="bg-card rounded-xl border border-border overflow-hidden flex flex-col group transition-shadow hover:shadow-md cursor-pointer"
                >
                  <div className="relative aspect-square bg-muted overflow-hidden">
                    <img
                      src={DEAL_IMAGES[item.id] ?? '/airo-assets/images/pages/home/hero'}
                      alt={item.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                      width={200}
                      height={200}
                    />
                    <span className={`absolute top-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wide ${BADGE_CLASSES[item.badgeColor] ?? 'bg-primary text-white'}`}>
                      {item.badge}
                    </span>
                    <span className="absolute top-2 right-2 h-9 w-9 rounded-full bg-secondary/90 text-white text-[11px] font-black flex items-center justify-center leading-none">
                      -{item.discount}
                    </span>
                  </div>

                  <div className="p-3 flex flex-col flex-1">
                    <p className="text-sm font-semibold text-foreground leading-snug mb-1">{item.name}</p>
                    <p className="text-[11px] text-muted-foreground leading-snug mb-2 flex-1">{item.description}</p>
                    <div className="flex items-center gap-2 mb-2.5">
                      <span className="text-base font-black text-primary">{item.salePrice}</span>
                      <span className="text-xs text-muted-foreground line-through">{item.originalPrice}</span>
                    </div>
                    <button className="w-full flex items-center justify-center gap-1.5 h-8 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 transition">
                      <ShoppingCart className="h-3.5 w-3.5" />
                      Shop
                    </button>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* ── 6. PROMISE ──────────────────────────────────────────────────── */}
        <section className="bg-muted py-12 sm:py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-10">
              <h2 className="text-2xl sm:text-3xl font-bold text-foreground mb-3">{home.promise.heading}</h2>
              <p className="text-muted-foreground max-w-2xl mx-auto text-sm sm:text-base">{home.promise.subtext}</p>
            </div>
            <motion.div
              variants={stagger}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: '-60px' }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6"
            >
              {home.promise.items.map((item) => (
                <motion.div
                  key={item.id}
                  variants={fadeUp}
                  className="bg-card rounded-xl border border-border p-5 flex flex-col items-center text-center hover:shadow-md transition-shadow"
                >
                  <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                    {item.icon === 'lock' && <Lock className="h-6 w-6 text-primary" />}
                    {item.icon === 'truck' && <Truck className="h-6 w-6 text-primary" />}
                    {item.icon === 'shield' && <ShieldCheck className="h-6 w-6 text-primary" />}
                    {item.icon === 'refresh' && <RefreshCw className="h-6 w-6 text-primary" />}
                  </div>
                  <h3 className="font-bold text-foreground text-sm mb-2">{item.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{item.description}</p>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* ── 7. BOTTOM CTA ───────────────────────────────────────────────── */}
        <section className="bg-secondary py-14 sm:py-20">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
            <h2 className="text-3xl sm:text-4xl font-black text-white mb-3">{home.cta.heading}</h2>
            <p className="text-white/70 text-sm sm:text-base mb-8">{home.cta.subtext}</p>
            <Link
              to="/shop"
              className="inline-flex items-center gap-2 bg-primary text-primary-foreground font-bold px-8 py-4 rounded-lg hover:bg-primary/90 transition text-base"
            >
              <span>{home.cta.cta}</span>
              <ArrowRight className="h-5 w-5" />
            </Link>

            <div className="mt-10 flex flex-col items-center gap-1">
              <div className="flex items-center gap-2 text-white/60 text-sm">
                <MessageCircle className="h-4 w-4" />
                <span>{home.cta.supportText}</span>
              </div>
              <p className="text-white/40 text-xs">{home.cta.supportSubtext}</p>
            </div>
          </div>
        </section>

      </main>
    </>
  );
}
