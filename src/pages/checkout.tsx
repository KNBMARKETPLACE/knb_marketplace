/**
 * KNB Marketplace — Interactive Ghana Checkout Page
 * /checkout
 *
 * Steps: Contact → Delivery Address → Coupon → Summary → Pay
 */

import { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Helmet } from '@dr.pogodin/react-helmet';
import {
  ChevronRight,
  ChevronLeft,
  ShoppingBag,
  MapPin,
  Tag,
  CreditCard,
  CheckCircle,
  Loader2,
  AlertCircle,
  Truck,
} from 'lucide-react';
import { useCart } from '@/lib/cart-store';
import {
  fetchDeliveryZones,
  calculateCheckout,
  createOrder,
  initializePayment,
  formatGHS,
  type DeliveryZone,
  type CheckoutCalculation,
} from '@/lib/api';
import { GHANA_REGIONS } from '@/lib/ghana-regions';

// ── Types ─────────────────────────────────────────────────────────────────────

interface ContactForm {
  email: string;
  phone: string;
}

interface AddressForm {
  region: string;
  city: string;
  digitalAddress: string;
  streetLandmarkDescription: string;
  deliveryZoneId: string;
}

// ── Step indicator ────────────────────────────────────────────────────────────

const STEPS = ['Contact', 'Delivery', 'Coupon & Summary', 'Payment'];

function StepIndicator({ current }: { current: number }) {
  return (
    <nav aria-label="Checkout steps" className="flex items-center gap-0 mb-8 overflow-x-auto pb-1">
      {STEPS.map((label, idx) => (
        <div key={label} className="flex items-center">
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
            idx < current
              ? 'text-green-700 bg-green-100'
              : idx === current
                ? 'text-white bg-primary'
                : 'text-muted-foreground bg-muted'
          }`}>
            {idx < current ? (
              <CheckCircle className="h-3.5 w-3.5" />
            ) : (
              <span className="h-4 w-4 rounded-full border-2 flex items-center justify-center text-[10px] leading-none border-current">
                {idx + 1}
              </span>
            )}
            {label}
          </div>
          {idx < STEPS.length - 1 && (
            <ChevronRight className="h-4 w-4 text-muted-foreground mx-0.5 flex-shrink-0" />
          )}
        </div>
      ))}
    </nav>
  );
}

// ── Field helpers ─────────────────────────────────────────────────────────────

function FieldError({ msg }: { msg?: string }) {
  if (!msg) return null;
  return <p className="text-xs text-destructive mt-1 flex items-center gap-1"><AlertCircle className="h-3 w-3" />{msg}</p>;
}

function Label({ htmlFor, children, required }: { htmlFor: string; children: React.ReactNode; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="block text-sm font-medium text-foreground mb-1">
      {children}{required && <span className="text-destructive ml-0.5">*</span>}
    </label>
  );
}

const inputCls = "w-full h-11 px-3 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition";
const selectCls = "w-full h-11 px-3 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition";

// ── Main component ────────────────────────────────────────────────────────────

export default function CheckoutPage() {
  const { items, subtotal, clearCart } = useCart();
  const navigate = useNavigate();

  const [step, setStep]               = useState(0);
  const [contact, setContact]         = useState<ContactForm>({ email: '', phone: '' });
  const [address, setAddress]         = useState<AddressForm>({
    region: '', city: '', digitalAddress: '', streetLandmarkDescription: '', deliveryZoneId: '',
  });
  const [couponCode, setCouponCode]   = useState('');
  const [zones, setZones]             = useState<DeliveryZone[]>([]);
  const [calc, setCalc]               = useState<CheckoutCalculation | null>(null);
  const [calcError, setCalcError]     = useState('');
  const [calcLoading, setCalcLoading] = useState(false);
  const [errors, setErrors]           = useState<Record<string, string>>({});
  const [submitting, setSubmitting]   = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Load delivery zones
  useEffect(() => {
    fetchDeliveryZones().then(setZones).catch(console.error);
  }, []);

  // Recalculate when entering summary step
  const recalculate = useCallback(async () => {
    if (items.length === 0 || !address.deliveryZoneId) return;
    setCalcLoading(true);
    setCalcError('');
    try {
      const result = await calculateCheckout(
        items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        address.deliveryZoneId,
        couponCode || undefined
      );
      setCalc(result);
    } catch (err) {
      setCalcError(err instanceof Error ? err.message : 'Failed to calculate totals');
    } finally {
      setCalcLoading(false);
    }
  }, [items, address.deliveryZoneId, couponCode]);

  useEffect(() => {
    if (step === 2) recalculate();
  }, [step, recalculate]);

  // Redirect if cart empty
  if (items.length === 0 && step === 0) {
    return (
      <main className="max-w-lg mx-auto px-4 py-20 text-center">
        <Helmet><title>Checkout — KNB Marketplace</title></Helmet>
        <ShoppingBag className="h-16 w-16 text-muted-foreground/30 mx-auto mb-4" />
        <h1 className="text-xl font-semibold mb-2">Your cart is empty</h1>
        <p className="text-muted-foreground mb-6 text-sm">Add some products before checking out.</p>
        <Link to="/shop" className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-primary text-white font-semibold text-sm hover:bg-primary/90 transition">
          Browse Products
        </Link>
      </main>
    );
  }

  // ── Validation ──────────────────────────────────────────────────────────────

  function validateContact(): boolean {
    const errs: Record<string, string> = {};
    if (!contact.email.trim()) errs['email'] = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) errs['email'] = 'Enter a valid email address';
    if (!contact.phone.trim()) errs['phone'] = 'Phone number is required';
    else if (!/^(\+233|0)\d{9}$/.test(contact.phone.replace(/\s/g, '')))
      errs['phone'] = 'Enter a valid Ghanaian phone number (+233XXXXXXXXX or 0XXXXXXXXX)';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function validateAddress(): boolean {
    const errs: Record<string, string> = {};
    if (!address.region) errs['region'] = 'Select a region';
    if (!address.city.trim()) errs['city'] = 'City/Town is required';
    if (!address.digitalAddress.trim()) errs['digitalAddress'] = 'GhanaPost GPS address is required';
    else if (!/^[A-Z]{2}-\d{2,4}-\d{3,5}$/i.test(address.digitalAddress.trim()))
      errs['digitalAddress'] = 'Format: XX-DDD-DDDD (e.g. GA-183-9021)';
    if (!address.streetLandmarkDescription.trim())
      errs['streetLandmarkDescription'] = 'Landmark/directions are required';
    if (!address.deliveryZoneId) errs['deliveryZoneId'] = 'Select a delivery zone';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  // ── Step navigation ─────────────────────────────────────────────────────────

  const handleContactNext = () => { if (validateContact()) setStep(1); };
  const handleAddressNext = () => { if (validateAddress()) setStep(2); };

  // ── Payment submission ──────────────────────────────────────────────────────

  const handlePay = async () => {
    if (!calc) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const deliveryAddress = {
        countryCode: 'GH',
        region: address.region,
        city: address.city,
        digitalAddress: address.digitalAddress.toUpperCase(),
        streetLandmarkDescription: address.streetLandmarkDescription,
        recipientPhone: contact.phone,
      };

      const order = await createOrder({
        items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        deliveryZoneId: address.deliveryZoneId,
        couponCode: couponCode || undefined,
        deliveryAddress,
        guestEmail: contact.email,
      });

      const payment = await initializePayment(order.orderId, 'mock');

      clearCart();

      // Redirect to payment URL (Paystack / mock)
      if (payment.checkoutUrl && payment.checkoutUrl.startsWith('http')) {
        window.location.href = payment.checkoutUrl;
      } else {
        // Mock adapter returns a local confirmation URL
        navigate(`/orders/${order.orderId}?email=${encodeURIComponent(contact.email)}`);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Payment failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <>
      <Helmet>
        <title>Checkout — KNB Marketplace</title>
        <meta name="description" content="Complete your order for authentic American groceries delivered in Ghana." />
        <link rel="canonical" href="https://knbqt.com/checkout" />
        <meta name="robots" content="noindex" />
      </Helmet>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
        <h1 className="text-2xl font-bold text-foreground mb-6">Checkout</h1>

        <StepIndicator current={step} />

        {/* ── Step 0: Contact ─────────────────────────────────────────────── */}
        {step === 0 && (
          <section aria-labelledby="step-contact">
            <div className="flex items-center gap-2 mb-5">
              <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                <CreditCard className="h-4 w-4 text-primary" />
              </div>
              <h2 id="step-contact" className="text-lg font-semibold">Contact details</h2>
            </div>

            <div className="space-y-4">
              <div>
                <Label htmlFor="email" required>Email address</Label>
                <input
                  id="email"
                  type="email"
                  value={contact.email}
                  onChange={(e) => setContact({ ...contact, email: e.target.value })}
                  placeholder="you@example.com"
                  className={inputCls}
                  autoComplete="email"
                />
                <FieldError msg={errors['email']} />
              </div>

              <div>
                <Label htmlFor="phone" required>Ghanaian phone number</Label>
                <input
                  id="phone"
                  type="tel"
                  value={contact.phone}
                  onChange={(e) => setContact({ ...contact, phone: e.target.value })}
                  placeholder="+233 55 363 0737"
                  className={inputCls}
                  autoComplete="tel"
                />
                <p className="text-xs text-muted-foreground mt-1">Format: +233XXXXXXXXX or 0XXXXXXXXX</p>
                <FieldError msg={errors['phone']} />
              </div>
            </div>

            <button
              onClick={handleContactNext}
              className="mt-6 flex items-center gap-2 px-6 py-3 rounded-xl bg-primary text-white font-semibold text-sm hover:bg-primary/90 transition"
            >
              Continue to Delivery <ChevronRight className="h-4 w-4" />
            </button>
          </section>
        )}

        {/* ── Step 1: Delivery address ────────────────────────────────────── */}
        {step === 1 && (
          <section aria-labelledby="step-delivery">
            <div className="flex items-center gap-2 mb-5">
              <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                <MapPin className="h-4 w-4 text-primary" />
              </div>
              <h2 id="step-delivery" className="text-lg font-semibold">Delivery address</h2>
            </div>

            <div className="space-y-4">
              {/* Region */}
              <div>
                <Label htmlFor="region" required>Administrative region</Label>
                <select
                  id="region"
                  value={address.region}
                  onChange={(e) => setAddress({ ...address, region: e.target.value })}
                  className={selectCls}
                >
                  <option value="">Select region…</option>
                  {GHANA_REGIONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
                <FieldError msg={errors['region']} />
              </div>

              {/* City */}
              <div>
                <Label htmlFor="city" required>City / Town</Label>
                <input
                  id="city"
                  type="text"
                  value={address.city}
                  onChange={(e) => setAddress({ ...address, city: e.target.value })}
                  placeholder="e.g. Accra, Kumasi, Takoradi"
                  className={inputCls}
                  autoComplete="address-level2"
                />
                <FieldError msg={errors['city']} />
              </div>

              {/* GhanaPost GPS */}
              <div>
                <Label htmlFor="digitalAddress" required>GhanaPost GPS digital address</Label>
                <input
                  id="digitalAddress"
                  type="text"
                  value={address.digitalAddress}
                  onChange={(e) => setAddress({ ...address, digitalAddress: e.target.value.toUpperCase() })}
                  placeholder="e.g. GA-183-9021"
                  className={inputCls}
                  autoComplete="off"
                  maxLength={12}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Find yours at <a href="https://ghanapostgps.com" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">ghanapostgps.com</a>
                </p>
                <FieldError msg={errors['digitalAddress']} />
              </div>

              {/* Landmark */}
              <div>
                <Label htmlFor="landmark" required>Landmark / directions</Label>
                <textarea
                  id="landmark"
                  value={address.streetLandmarkDescription}
                  onChange={(e) => setAddress({ ...address, streetLandmarkDescription: e.target.value })}
                  placeholder="e.g. Opposite Shell filling station, near Accra Mall, blue gate"
                  rows={3}
                  className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition resize-none"
                />
                <FieldError msg={errors['streetLandmarkDescription']} />
              </div>

              {/* Delivery zone */}
              <div>
                <Label htmlFor="zone" required>Delivery zone</Label>
                <select
                  id="zone"
                  value={address.deliveryZoneId}
                  onChange={(e) => setAddress({ ...address, deliveryZoneId: e.target.value })}
                  className={selectCls}
                >
                  <option value="">Select delivery zone…</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.zoneName} — {formatGHS(parseFloat(z.baseFee))}
                      {z.estimatedDeliveryTime ? ` (${z.estimatedDeliveryTime})` : ''}
                    </option>
                  ))}
                </select>
                <FieldError msg={errors['deliveryZoneId']} />
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setStep(0)}
                className="flex items-center gap-1 px-4 py-3 rounded-xl border border-border text-sm font-medium hover:bg-muted transition"
              >
                <ChevronLeft className="h-4 w-4" /> Back
              </button>
              <button
                onClick={handleAddressNext}
                className="flex items-center gap-2 px-6 py-3 rounded-xl bg-primary text-white font-semibold text-sm hover:bg-primary/90 transition"
              >
                Continue to Summary <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {/* ── Step 2: Coupon + Summary ────────────────────────────────────── */}
        {step === 2 && (
          <section aria-labelledby="step-summary">
            <div className="flex items-center gap-2 mb-5">
              <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                <Tag className="h-4 w-4 text-primary" />
              </div>
              <h2 id="step-summary" className="text-lg font-semibold">Order summary</h2>
            </div>

            {/* Coupon */}
            <div className="mb-5">
              <Label htmlFor="coupon">Coupon code (optional)</Label>
              <div className="flex gap-2">
                <input
                  id="coupon"
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="e.g. SAVE10"
                  className={`${inputCls} flex-1`}
                />
                <button
                  onClick={recalculate}
                  disabled={calcLoading}
                  className="px-4 h-11 rounded-xl border border-border text-sm font-medium hover:bg-muted disabled:opacity-50 transition"
                >
                  {calcLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Apply'}
                </button>
              </div>
              {calcError && (
                <p className="text-xs text-destructive mt-1 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3" />{calcError}
                </p>
              )}
            </div>

            {/* Line items */}
            <div className="rounded-2xl border border-border overflow-hidden mb-4">
              <div className="bg-muted/50 px-4 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Items ({items.length})
              </div>
              <ul className="divide-y divide-border">
                {items.map((item) => (
                  <li key={item.productId} className="flex items-center gap-3 px-4 py-3">
                    <div className="h-10 w-10 rounded-lg bg-muted flex-shrink-0 overflow-hidden">
                      {item.imageUrl && (
                        <img src={item.imageUrl} alt={item.imageAlt ?? ''} className="h-full w-full object-contain p-1" loading="lazy" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{item.title}</p>
                      <p className="text-xs text-muted-foreground">Qty: {item.quantity}</p>
                    </div>
                    <span className="text-sm font-semibold text-foreground flex-shrink-0">
                      {formatGHS(item.price * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Totals */}
            {calcLoading ? (
              <div className="flex items-center justify-center py-6 gap-2 text-muted-foreground text-sm">
                <Loader2 className="h-4 w-4 animate-spin" /> Calculating totals…
              </div>
            ) : calc ? (
              <div className="rounded-2xl border border-border overflow-hidden mb-6">
                <dl className="divide-y divide-border">
                  <div className="flex justify-between px-4 py-3 text-sm">
                    <dt className="text-muted-foreground">Subtotal</dt>
                    <dd className="font-medium">{formatGHS(calc.subtotal)}</dd>
                  </div>
                  {calc.discount > 0 && (
                    <div className="flex justify-between px-4 py-3 text-sm">
                      <dt className="text-green-700">Coupon discount</dt>
                      <dd className="font-medium text-green-700">−{formatGHS(calc.discount)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between px-4 py-3 text-sm">
                    <dt className="text-muted-foreground flex items-center gap-1.5">
                      <Truck className="h-3.5 w-3.5" />
                      Shipping
                    </dt>
                    <dd className="font-medium">{formatGHS(calc.shippingFee)}</dd>
                  </div>
                  <div className="flex justify-between px-4 py-3 bg-muted/30">
                    <dt className="font-bold text-foreground">Total</dt>
                    <dd className="font-bold text-primary text-lg">{formatGHS(calc.total)}</dd>
                  </div>
                </dl>
              </div>
            ) : (
              <div className="rounded-2xl border border-border px-4 py-3 mb-6">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Subtotal (estimated)</span>
                  <span className="font-medium">{formatGHS(subtotal)}</span>
                </div>
              </div>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => setStep(1)}
                className="flex items-center gap-1 px-4 py-3 rounded-xl border border-border text-sm font-medium hover:bg-muted transition"
              >
                <ChevronLeft className="h-4 w-4" /> Back
              </button>
              <button
                onClick={() => setStep(3)}
                disabled={!calc}
                className="flex items-center gap-2 px-6 py-3 rounded-xl bg-primary text-white font-semibold text-sm hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition"
              >
                Continue to Payment <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {/* ── Step 3: Payment ─────────────────────────────────────────────── */}
        {step === 3 && calc && (
          <section aria-labelledby="step-payment">
            <div className="flex items-center gap-2 mb-5">
              <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                <CreditCard className="h-4 w-4 text-primary" />
              </div>
              <h2 id="step-payment" className="text-lg font-semibold">Confirm & pay</h2>
            </div>

            {/* Review summary */}
            <div className="rounded-2xl border border-border p-4 mb-5 space-y-3 text-sm">
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Contact</p>
                <p className="font-medium">{contact.email}</p>
                <p className="text-muted-foreground">{contact.phone}</p>
              </div>
              <div className="border-t border-border pt-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Delivery</p>
                <p className="font-medium">{address.city}, {address.region}</p>
                <p className="text-muted-foreground">{address.digitalAddress}</p>
                <p className="text-muted-foreground text-xs mt-0.5">{address.streetLandmarkDescription}</p>
              </div>
              <div className="border-t border-border pt-3">
                <div className="flex justify-between font-bold">
                  <span>Total due</span>
                  <span className="text-primary text-lg">{formatGHS(calc.total)}</span>
                </div>
              </div>
            </div>

            {submitError && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-destructive/10 text-destructive text-sm mb-4">
                <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                {submitError}
              </div>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => setStep(2)}
                disabled={submitting}
                className="flex items-center gap-1 px-4 py-3 rounded-xl border border-border text-sm font-medium hover:bg-muted disabled:opacity-50 transition"
              >
                <ChevronLeft className="h-4 w-4" /> Back
              </button>
              <button
                onClick={handlePay}
                disabled={submitting}
                className="flex-1 flex items-center justify-center gap-2 h-12 rounded-xl bg-primary text-white font-bold text-sm hover:bg-primary/90 disabled:opacity-60 transition"
              >
                {submitting ? (
                  <><Loader2 className="h-4 w-4 animate-spin" /> Processing…</>
                ) : (
                  <><CreditCard className="h-4 w-4" /> Pay {formatGHS(calc.total)}</>
                )}
              </button>
            </div>

            <p className="text-xs text-muted-foreground text-center mt-3">
              Payments are processed securely via Paystack.
            </p>
          </section>
        )}
      </main>
    </>
  );
}
