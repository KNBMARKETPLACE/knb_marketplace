import { RouteObject } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import HomePage from './pages/index';
import ProdNotFoundPage from './pages/_404';

const NotFoundPage = ProdNotFoundPage;

// Storefront pages
const ShopPage          = lazy(() => import('./pages/shop'));
const ProductDetailPage = lazy(() => import('./pages/products/[slug]'));
const CheckoutPage      = lazy(() => import('./pages/checkout'));
const OrderDetailPage   = lazy(() => import('./pages/orders/[id]'));

// Admin pages
const AdminLayout       = lazy(() => import('./layouts/AdminLayout'));
const AdminOverview     = lazy(() => import('./pages/admin/index'));
const AdminOrders       = lazy(() => import('./pages/admin/orders/index'));
const AdminOrderDetail  = lazy(() => import('./pages/admin/orders/[id]'));
const AdminInventory    = lazy(() => import('./pages/admin/inventory/index'));
const AdminCoupons      = lazy(() => import('./pages/admin/coupons/index'));
const AdminUsers        = lazy(() => import('./pages/admin/users/index'));
const AdminSecurity     = lazy(() => import('./pages/admin/security/index'));

const AdminSpinner = () => (
  <div className="flex items-center justify-center h-screen">
    <div className="h-8 w-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
  </div>
);

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <HomePage />,
  },
  {
    path: '/shop',
    element: <ShopPage />,
  },
  {
    path: '/products/:slug',
    element: <ProductDetailPage />,
  },
  {
    path: '/checkout',
    element: <CheckoutPage />,
  },
  {
    path: '/orders/:id',
    element: <OrderDetailPage />,
  },
  // ── Admin portal ────────────────────────────────────────────────────────────
  {
    path: '/admin',
    element: (
      <Suspense fallback={<AdminSpinner />}>
        <AdminLayout />
      </Suspense>
    ),
    children: [
      { index: true, element: <AdminOverview /> },
      { path: 'orders',     element: <AdminOrders /> },
      { path: 'orders/:id', element: <AdminOrderDetail /> },
      { path: 'inventory',  element: <AdminInventory /> },
      { path: 'coupons',    element: <AdminCoupons /> },
      { path: 'users',      element: <AdminUsers /> },
      { path: 'security',   element: <AdminSecurity /> },
    ],
  },
  {
    path: '*',
    element: <NotFoundPage />,
  },
];

export type Path = '/' | '/shop' | '/checkout';
export type Params = Record<string, string | undefined>;
