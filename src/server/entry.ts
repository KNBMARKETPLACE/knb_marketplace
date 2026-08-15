import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { fileURLToPath } from "node:url";
import { dirname, extname, join } from "node:path";
import { readFileSync } from "node:fs";
import cookieParser from "cookie-parser";

// <api-imports>
import healthGet from "./api/health/GET";
// Auth routes
import authRegisterPost from "./api/auth/register/POST";
import authLoginPost from "./api/auth/login/POST";
import authLogoutPost from "./api/auth/logout/POST";
import authMeGet from "./api/auth/me/GET";
import authForgotPasswordPost from "./api/auth/forgot-password/POST";
import authResetPasswordPost from "./api/auth/reset-password/POST";
import authMfaVerifyPost from "./api/auth/mfa/verify/POST";
import authMfaSetupPost from "./api/auth/mfa/setup/POST";
import authMfaSetupConfirmPost from "./api/auth/mfa/setup/confirm/POST";
// Product & category routes
import categoriesGet from "./api/categories/GET";
import productsGet from "./api/products/GET";
import productSlugGet from "./api/products/[slug]/GET";
// Sumundi integration routes
import sumundiSyncBatchPost from "./api/integrations/sumundi/sync-batch/POST";
import sumundiSyncStatusGet from "./api/integrations/sumundi/sync-status/GET";
import sumundiWebhookPost from "./api/integrations/sumundi/webhook/POST";
// Admin merchandising routes
import adminProductMerchandisingPut from "./api/admin/products/[id]/merchandising/PUT";
import adminProductImagesPost from "./api/admin/products/[id]/images/POST";
import adminProductImagesReorderPut from "./api/admin/products/[id]/images/reorder/PUT";
import adminProductPromotionsPost from "./api/admin/products/[id]/promotions/POST";
// Address routes
import addressesGet from "./api/addresses/GET";
import addressesPost from "./api/addresses/POST";
import addressIdPut from "./api/addresses/[id]/PUT";
import addressIdDelete from "./api/addresses/[id]/DELETE";
// Shipping routes
import shippingZonesGet from "./api/shipping/zones/GET";
// Checkout routes
import checkoutCalculatePost from "./api/checkout/calculate/POST";
// Order routes
import checkoutOrderPost from "./api/checkout/order/POST";
// Payment routes
import paymentsInitializePost from "./api/payments/initialize/POST";
import paymentsWebhookPost from "./api/payments/webhook/provider/POST";
// Order lookup
import ordersIdGet from "./api/orders/id/GET";
// Admin order management
import adminOrdersGet from "./api/admin/orders/GET";
import adminOrdersIdGet from "./api/admin/orders/id/GET";
import adminOrdersIdStatusPut from "./api/admin/orders/id/status/PUT";
import adminOrdersIdRefundPost from "./api/admin/orders/id/refund/POST";
// Admin reports
import adminReportsOverviewGet from "./api/admin/reports/overview/GET";
import adminReportsSalesGet from "./api/admin/reports/sales/GET";
// Admin users
import adminUsersGet from "./api/admin/users/GET";
import adminUsersIdRolePut from "./api/admin/users/id/role/PUT";
// Admin audit log
import adminAuditlogGet from "./api/admin/auditlog/GET";
// Admin coupons
import adminCouponsGet from "./api/admin/coupons/GET";
import adminCouponsPost from "./api/admin/coupons/POST";
// </api-imports>

// Auth middleware
import { authenticateUser, requireRole, optionalAuth, PRIVILEGED_ROLES } from "./auth/middleware";
import { authRateLimit } from "./auth/rate-limit";
import { seoRoutes } from "../lib/seo-routes";
import {
	loadAdSenseRuntimeConfig,
	resolveAdSenseTextFile,
	type AdSenseRuntimeConfig,
} from "./adsense-manifest";
import { loadIndexNowKey } from "./indexnow-key";
import { isSystemHost } from "./seo-host";
import { llmsTxtHandler } from "./llms-txt";

export interface SsrRenderResult {
	html: string;
	head: string;
	status: number;
	redirect?: string;
}

export function registerAdSenseTextRoutes(app: Express, config: AdSenseRuntimeConfig): void {
	app.get("/ads.txt", (_req, res) => {
		const content = resolveAdSenseTextFile(config, "adsTxt");
		if (content === null) {
			res
				.status(404)
				.type("text/plain")
				.set("Cache-Control", "no-cache")
				.send("Not found\n");
			return;
		}
		res.type("text/plain").set("Cache-Control", "no-cache").send(content);
	});

	app.get("/app-ads.txt", (_req, res) => {
		const content = resolveAdSenseTextFile(config, "appAdsTxt");
		if (content === null) {
			res
				.status(404)
				.type("text/plain")
				.set("Cache-Control", "no-cache")
				.send("Not found\n");
			return;
		}
		res.type("text/plain").set("Cache-Control", "no-cache").send(content);
	});
}

export function renderSsrDocument(
	template: string,
	result: Pick<SsrRenderResult, "head" | "html">,
	adSenseConfig: Pick<AdSenseRuntimeConfig, "scriptHtml">,
): string {
	const head = [result.head, adSenseConfig.scriptHtml].filter(Boolean).join("\n");
	return template
		.replace("<!--app-head-->", () => head)
		.replace("<!--app-html-->", () => result.html);
}

function normalizeCommerceApiBaseUrlEnv() {
	if (process.env.GODADDY_API_BASE_URL) return;
	const hostOnly = process.env.VITE_GODADDY_API_HOST;
	if (!hostOnly) return;
	const normalizedHost = hostOnly.replace(/^https?:\/\//, "").trim();
	if (!normalizedHost) return;
	process.env.GODADDY_API_BASE_URL = `https://${normalizedHost}`;
}

normalizeCommerceApiBaseUrlEnv();

const app = express();

// Honour x-forwarded-* from the load balancer so req.protocol/req.hostname
// reflect the public-facing values. Express-maintained parsing respects the
// existing trust-proxy config; direct header reads would let a client spoof
// the sitemap origin in robots.txt.
app.set("trust proxy", true);

// Capture raw body for HMAC verification BEFORE express.json() parses it.
// Activates for: /api/payments/webhook/* (Paystack) and
//                /api/integrations/sumundi/sync-batch (Sumundi automated push).
// Attaches rawBody: Buffer to req, then calls next() so express.json() still runs.
app.use((req: Request, _res: Response, next: NextFunction) => {
	const needsRaw =
		req.path.startsWith('/api/payments/webhook') ||
		req.path === '/api/integrations/sumundi/sync-batch';
	if (!needsRaw) {
		next();
		return;
	}
	const chunks: Buffer[] = [];
	req.on('data', (chunk: Buffer) => chunks.push(chunk));
	req.on('end', () => {
		(req as Request & { rawBody: Buffer }).rawBody = Buffer.concat(chunks);
		next();
	});
	req.on('error', next);
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// <api-registrations>
app.get("/api/health", healthGet);

// ── Auth routes ───────────────────────────────────────────────────────────────
// Rate-limited endpoints
app.post("/api/auth/register", authRateLimit(), authRegisterPost);
app.post("/api/auth/login", authRateLimit(), authLoginPost);
app.post("/api/auth/forgot-password", authRateLimit(), authForgotPasswordPost);
app.post("/api/auth/reset-password", authRateLimit(), authResetPasswordPost);

// Session endpoints
app.post("/api/auth/logout", authLogoutPost);
app.get("/api/auth/me", authenticateUser, authMeGet);

// MFA endpoints
app.post("/api/auth/mfa/verify", authMfaVerifyPost);
app.post("/api/auth/mfa/setup", authenticateUser, authMfaSetupPost);
app.post("/api/auth/mfa/setup/confirm", authenticateUser, authMfaSetupConfirmPost);

// ── Public product & category routes ─────────────────────────────────────────
app.get("/api/categories", categoriesGet);
app.get("/api/products", productsGet);
app.get("/api/products/:slug", productSlugGet);

// ── Sumundi integration routes ────────────────────────────────────────────────
// Automated inbound push: authenticated by HMAC-SHA256 signature (X-Sumundi-Signature),
// NOT by session cookie — Sumundi's server-to-server call has no user session.
app.post("/api/integrations/sumundi/sync-batch", sumundiSyncBatchPost);
// Manual admin trigger: session-authenticated, OWNER or ORDER_MANAGER only.
// Sets adminBypass flag so the handler skips HMAC and uses session auth instead.
app.post(
  "/api/integrations/sumundi/sync-batch/admin-trigger",
  authenticateUser,
  requireRole(['OWNER', 'ORDER_MANAGER']),
  (req: Request & { adminBypass?: boolean }, _res: Response, next: NextFunction) => {
    req.adminBypass = true;
    next();
  },
  sumundiSyncBatchPost,
);
// Sync status: last sync time + SKU count from sync_attempts
app.get("/api/integrations/sumundi/sync-status", authenticateUser, requireRole(['OWNER', 'ORDER_MANAGER', 'INVENTORY_VIEWER']), sumundiSyncStatusGet);
app.post("/api/integrations/sumundi/webhook", sumundiWebhookPost);

// ── Admin merchandising routes ────────────────────────────────────────────────
app.put("/api/admin/products/:id/merchandising", authenticateUser, requireRole(PRIVILEGED_ROLES), adminProductMerchandisingPut);
app.post("/api/admin/products/:id/images", authenticateUser, requireRole(PRIVILEGED_ROLES), adminProductImagesPost);
app.put("/api/admin/products/:id/images/reorder", authenticateUser, requireRole(PRIVILEGED_ROLES), adminProductImagesReorderPut);
app.post("/api/admin/products/:id/promotions", authenticateUser, requireRole(PRIVILEGED_ROLES), adminProductPromotionsPost);

// ── Address routes ────────────────────────────────────────────────────────────
app.get("/api/addresses", authenticateUser, addressesGet);
app.post("/api/addresses", authenticateUser, addressesPost);
app.put("/api/addresses/:id", authenticateUser, addressIdPut);
app.delete("/api/addresses/:id", authenticateUser, addressIdDelete);

// ── Shipping routes ───────────────────────────────────────────────────────────
app.get("/api/shipping/zones", shippingZonesGet);

// ── Checkout routes ───────────────────────────────────────────────────────────
// optionalAuth so guests can calculate; coupon per-user limits use req.user if present
app.post("/api/checkout/calculate", optionalAuth, checkoutCalculatePost);
app.post("/api/checkout/order", optionalAuth, checkoutOrderPost);

// ── Payment routes ────────────────────────────────────────────────────────────
app.post("/api/payments/initialize", optionalAuth, paymentsInitializePost);
// Webhook: no auth — verified by HMAC signature inside the handler
app.post("/api/payments/webhook/:provider", paymentsWebhookPost);

// ── Order lookup ──────────────────────────────────────────────────────────────
app.get("/api/orders/:id", optionalAuth, ordersIdGet);

// ── Admin order management ────────────────────────────────────────────────────
const ORDER_ADMIN_ROLES = ['OWNER', 'ORDER_MANAGER', 'CUSTOMER_SUPPORT'] as const;
const ORDER_MUTATE_ROLES = ['OWNER', 'ORDER_MANAGER'] as const;

app.get("/api/admin/orders", authenticateUser, requireRole([...ORDER_ADMIN_ROLES]), adminOrdersGet);
app.get("/api/admin/orders/:id", authenticateUser, requireRole([...ORDER_ADMIN_ROLES]), adminOrdersIdGet);
app.put("/api/admin/orders/:id/status", authenticateUser, requireRole([...ORDER_MUTATE_ROLES]), adminOrdersIdStatusPut);
// Refund: OWNER only — financial mutation
app.post("/api/admin/orders/:id/refund", authenticateUser, requireRole(['OWNER']), adminOrdersIdRefundPost);

// ── Admin reports ─────────────────────────────────────────────────────────────
const REPORT_ROLES = ['OWNER', 'ORDER_MANAGER', 'INVENTORY_VIEWER'] as const;
app.get("/api/admin/reports/overview", authenticateUser, requireRole([...REPORT_ROLES]), adminReportsOverviewGet);
app.get("/api/admin/reports/sales", authenticateUser, requireRole(['OWNER', 'ORDER_MANAGER']), adminReportsSalesGet);

// ── Admin users & roles ───────────────────────────────────────────────────────
app.get("/api/admin/users", authenticateUser, requireRole(['OWNER', 'CUSTOMER_SUPPORT']), adminUsersGet);
// Role update: OWNER only — privilege escalation
app.put("/api/admin/users/:id/role", authenticateUser, requireRole(['OWNER']), adminUsersIdRolePut);

// ── Admin audit log ───────────────────────────────────────────────────────────
app.get("/api/admin/audit-logs", authenticateUser, requireRole(['OWNER']), adminAuditlogGet);

// ── Admin coupons ─────────────────────────────────────────────────────────────
const COUPON_ROLES = ['OWNER', 'MARKETING_MANAGER'] as const;
app.get("/api/admin/coupons", authenticateUser, requireRole([...COUPON_ROLES]), adminCouponsGet);
app.post("/api/admin/coupons", authenticateUser, requireRole([...COUPON_ROLES]), adminCouponsPost);
// </api-registrations>

// Error middleware must be registered AFTER the routes it protects; Express
// only passes errors to middleware defined later in the stack.
app.use("/api", (err: unknown, req: Request, res: Response, _next: NextFunction) => {
	// Always respond JSON on /api so clients parsing response.json() don't
	// receive Express's default HTML error page for non-Error throws.
	console.error("ssr.api.error", {
		url: req.url,
		error: err instanceof Error ? err.stack : String(err),
	});
	res.status(500).json({ error: "Internal server error" });
});

function baseUrl(req: Request): string {
	return `${req.protocol}://${req.hostname}`;
}

function escapeXml(s: string): string {
	return s.replace(/[&<>"']/g, (c) =>
		({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!,
	);
}

app.get("/robots.txt", (req, res) => {
	if (isSystemHost(req)) {
		res
			.type("text/plain")
			.set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host")
			.send("User-agent: *\nDisallow: /\n");
		return;
	}
	const base = baseUrl(req);
	const body = [
		"User-agent: *",
		"Allow: /",
		"",
		`Sitemap: ${base}/sitemap.xml`,
		"",
	].join("\n");
	res.type("text/plain").set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host").send(body);
});

app.get("/sitemap.xml", (req, res) => {
	if (isSystemHost(req)) {
		const empty = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>\n`;
		res.type("application/xml").set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host").send(empty);
		return;
	}
	const base = baseUrl(req);
	const urls = seoRoutes
		.filter((r) => typeof r.path === "string" && r.path.startsWith("/"))
		.map((r) => {
			const loc = `${base}${r.path}`;
			const parts = [`    <loc>${escapeXml(loc)}</loc>`];
			if (r.lastmod) parts.push(`    <lastmod>${escapeXml(r.lastmod)}</lastmod>`);
			if (r.changefreq) parts.push(`    <changefreq>${r.changefreq}</changefreq>`);
			if (r.priority !== undefined)
				parts.push(`    <priority>${r.priority.toFixed(1)}</priority>`);
			return `  <url>\n${parts.join("\n")}\n  </url>`;
		})
		.join("\n");
	const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
	res.type("application/xml").set("Cache-Control", "public, max-age=60, must-revalidate").set("Vary", "Host").send(body);
});

app.get("/llms.txt", llmsTxtHandler);

if (import.meta.env.PROD) {
	const __dirname = dirname(fileURLToPath(import.meta.url));
	const clientDir = join(__dirname, "client");
	const adSenseRuntimeConfig = loadAdSenseRuntimeConfig(__dirname);
	const indexNowKey = loadIndexNowKey(__dirname);

	registerAdSenseTextRoutes(app, adSenseRuntimeConfig);

	if (indexNowKey !== null) {
		app.get(`/${indexNowKey}.txt`, (_req, res) => {
			res.type("text/plain").set("Cache-Control", "public, max-age=86400").send(indexNowKey);
		});
	}

	app.use(
		express.static(clientDir, {
			index: false,
			setHeaders(res, filePath) {
				res.set(
					"Cache-Control",
					filePath.includes("/assets/")
						? "public, max-age=31536000, immutable"
						: "no-cache",
				);
			},
		}),
	);

	app.use((_req, res, next) => {
		res.set("Cache-Control", "no-cache");
		next();
	});

	let template: string;
	try {
		template = readFileSync(join(clientDir, "index.html"), "utf-8");
	} catch (err) {
		console.error("ssr.template.load-failed", {
			path: join(clientDir, "index.html"),
			error: err instanceof Error ? err.message : String(err),
		});
		process.exit(1);
	}
	if (!template.includes("<!--app-head-->") || !template.includes("<!--app-html-->")) {
		// Fail fast at boot, same as a template load failure above: without
		// markers, every .replace() call on the render path is a no-op and we
		// would serve a shell with no <head> content and no rendered body on
		// every request. Preferring process.exit over a degraded mode ensures
		// an operator notices and fixes the build rather than serving broken
		// SEO-invisible pages indefinitely.
		console.error("ssr.template.markers-missing", {
			hasHead: template.includes("<!--app-head-->"),
			hasHtml: template.includes("<!--app-html-->"),
		});
		process.exit(1);
	}
	const fallbackShell = template
		.replace("<!--app-head-->", "")
		.replace("<!--app-html-->", "");

	// Resolve the SSR module once into a stable render function. A failed
	// load is unrecoverable at runtime - exiting lets the container
	// scheduler restart with a clean slate rather than leaving the server
	// to serve silent 503s indefinitely against a single startup log.
	let renderFn: ((url: string) => Promise<SsrRenderResult>) | null = null;
	const SSR_MODULE_LOAD_TIMEOUT_MS = 30_000;
	const loadTimeout = setTimeout(() => {
		if (renderFn !== null) return;
		console.error("ssr.module.load-timeout", {
			timeoutMs: SSR_MODULE_LOAD_TIMEOUT_MS,
		});
		process.exit(1);
	}, SSR_MODULE_LOAD_TIMEOUT_MS);
	loadTimeout.unref();
	import("../entry-server").then(
		(mod) => {
			clearTimeout(loadTimeout);
			renderFn = mod.render;
		},
		(err) => {
			clearTimeout(loadTimeout);
			console.error("ssr.module.load-failed", {
				error: err instanceof Error ? err.stack : String(err),
			});
			process.exit(1);
		},
	);

	app.get(/.*/, async (req, res, next) => {
		if (req.method !== "GET") return next();
		if (req.path.startsWith("/api")) return next();
		if (extname(req.path)) return next();
		const sendFallback = () =>
			res
				.status(503)
				.set("Content-Type", "text/html; charset=utf-8")
				.set("Cache-Control", "no-store")
				.send(fallbackShell);
		if (renderFn === null) {
			// Module not yet resolved; fall back without logging to avoid startup
			// noise before the first render is even possible. A terminal load
			// failure (import reject or 30s timeout) process.exit(1)s from the
			// loader above, so this branch is only the brief warmup window.
			return sendFallback();
		}
		try {
			const result = await renderFn(req.url);
			if (result.redirect) {
				// Redirect thrown from a loader/action surfaces as a Response.
				// Forward it so the browser actually navigates to the new URL
				// instead of seeing an empty shell with a stale status.
				res.redirect(result.status, result.redirect);
				return;
			}
			if (!result.html) {
				// A non-redirect Response was thrown from a loader (e.g.
				// `throw new Response(null, { status: 404 })`). renderToString
				// produced no markup, so we have a real status but no body.
				// Log so the case is observable in ops dashboards, and mark
				// no-store so CDNs don't cache an empty page as a valid hit.
				// User-visible 404 / error pages should come from a route
				// errorElement, not from this fallback path.
				console.error("ssr.render.error-response", {
					url: req.url,
					status: result.status,
				});
				res
					.status(result.status)
					.set("Content-Type", "text/html; charset=utf-8")
					.set("Cache-Control", "no-store")
					.send(fallbackShell);
				return;
			}
			// Per-host SEO injection. System URLs get a noindex meta so
			// crawlers drop them from the index over time; customer-attached
			// hosts get a self-canonical link so search engines treat them
			// as authoritative for the rendered content.
			const seoHead = isSystemHost(req)
				? `<meta name="robots" content="noindex,nofollow">`
				: `<link rel="canonical" href="${escapeXml(`${req.protocol}://${req.hostname}${req.path}`)}">`;
			// Function replacements disable String.replace's $-special sequences
			// ($&, $', $`, $$) so user-authored titles / JSON-LD like
			// "Save $& today" insert literally instead of being interpolated.
			const out = renderSsrDocument(
				template,
				{ ...result, head: seoHead + result.head },
				adSenseRuntimeConfig,
			);
			res
				.status(result.status)
				.set("Content-Type", "text/html; charset=utf-8")
				.set("Cache-Control", "no-cache")
				.send(out);
		} catch (err) {
			// 503 surfaces the failure in CDN/monitoring without caching a broken
			// page as success. console.error (not warn) puts it at the right log
			// level for the observability pipeline to alert on.
			console.error("ssr.render.failed", {
				url: req.url,
				// Log the full stack — React's renderToString annotates it with
				// the failing component's call tree, which the message alone
				// discards.
				error: err instanceof Error ? err.stack : String(err),
			});
			sendFallback();
		}
	});

	const shutdown = async (signal: string) => {
		console.log(`Got ${signal}, shutting down gracefully...`);
		// Scope the ERR_MODULE_NOT_FOUND suppression to the import() only.
		// A closeConnection() failure that happens to carry the same code
		// (unlikely but possible for wrapped errors) must not be silently
		// swallowed - it indicates a real db-close failure worth logging.
		let mod: { closeConnection?: () => Promise<void> | void } | null = null;
		try {
			const dbClient = "./db/client" + ".js";
			// Source-literal optional module path; no request, environment, or user input reaches import().
			// eslint-disable-next-line no-unsanitized/method
			mod = await import(/* @vite-ignore */ dbClient);
		} catch (error: unknown) {
			const code = (error as { code?: string } | null)?.code;
			if (code !== "ERR_MODULE_NOT_FOUND") {
				console.error("ssr.shutdown.db-import-failed", {
					error: error instanceof Error ? error.message : String(error),
				});
			}
		}
		if (mod && typeof mod.closeConnection === "function") {
			try {
				await mod.closeConnection();
				console.log("Database connections closed");
			} catch (error: unknown) {
				console.error("ssr.shutdown.db-close-failed", {
					error: error instanceof Error ? error.message : String(error),
				});
			}
		}
		process.exit(0);
	};

	(["SIGTERM", "SIGINT"] as const).forEach((signal) => {
		process.once(signal, () => {
			void shutdown(signal);
		});
	});

	const rawPort = process.env.PORT || "3000";
	const port = parseInt(rawPort, 10);
	if (!Number.isInteger(port) || port <= 0 || port > 65535) {
		// parseInt("abc") returns NaN; passing that to app.listen throws
		// synchronously before the server.on("error") handler below can catch
		// it. Fail fast with an actionable log rather than a cryptic crash.
		console.error("ssr.server.invalid-port", { rawPort });
		process.exit(1);
	}
	const host = process.env.HOST || "0.0.0.0";
	const server = app.listen(port, host, () => {
		console.log(`Server listening on http://${host}:${port}`);
	});
	server.on("error", (err: NodeJS.ErrnoException) => {
		console.error("ssr.server.listen-failed", {
			port,
			host,
			code: err.code,
			error: err.message,
		});
		process.exit(1);
	});
}

export default app;
