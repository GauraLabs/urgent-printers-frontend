@AGENTS.md

# Urgent Printers — Frontend

Next.js 16.2 e-commerce storefront for an India-based online printing business.

## Project layout

```
app/            Next.js App Router routes (root level — NOT under src/)
components/     Shared UI: layout/, common/, ui/ (shadcn), providers/
features/       Feature modules: home/, products/, cart/, checkout/, auth/, account/, wishlist/, theme/
lib/            api/, mock-data/, constants/, themes.ts, utils.ts
hooks/          useDebounce, useMounted
types/          index.ts — all TypeScript interfaces
docs/           Build logs (step-01…step-11), overview.md, deployment.md
```

Path alias `@/*` maps to `./` (project root). Never use `@/src/`.

## Non-negotiable rules

- **TypeScript strict** everywhere. No `any`. Every param, return, and prop must be typed.
- **Server Components are the default.** Only add `"use client"` when hooks, browser APIs, or event handlers are genuinely needed.
- **Mobile-first styles.** Default classes are mobile. Desktop via `lg:` / `md:` prefixes only.
- **All data fetching goes through `lib/api/`** exclusively. Components never import from `lib/mock-data/` directly.
- **`cn()` from `lib/utils.ts`** for all className logic (clsx + tailwind-merge).
- **`next/image`** for all images. **`next/link`** for all internal links.
- **INR currency** everywhere. Use `formatPrice()` and `formatPricePerUnit()` from `lib/utils.ts` — both use `en-IN` locale.

## shadcn/ui — base-nova style (critical)

This project uses `@base-ui/react`, not Radix UI. The APIs differ:

- **No `asChild` prop** on any component. Use `buttonVariants()` from `@/components/ui/button` applied to native `<a>` / `<button>` / `<Link>` elements instead.
- **`DropdownMenuLabel`** is `MenuGroupLabel` — it **must** be a direct child of `<DropdownMenuGroup>`. Using it bare inside `DropdownMenuContent` throws `MenuGroupRootContext is missing`.
- **`DropdownMenuTrigger`** renders as a button itself — do not wrap it in another `<button>`.
- Tailwind v4 is used — no `tailwind.config.js` needed. CSS variables in `app/globals.css`.

## Zustand + SSR (hydration)

Zustand `persist` stores (cart, auth, wishlist, theme) hydrate from `localStorage` on the client. The server renders with default values, causing React hydration mismatches if those values appear in the initial HTML.

**Fix pattern:** Use `useMounted` from `@/hooks/useMounted.ts`. Never render persisted store values (cart count, auth state) until `mounted === true`.

```tsx
const mounted = useMounted();
const displayCount = mounted ? itemCount : 0;
```

The auth store also has `_isHydrated` / `_setHydrated` via `onRehydrateStorage` — use this in `AuthGuard` to wait for rehydration before redirecting.

## Design system

- **"Rose Gold Boutique"** premium palette — blush/ivory backgrounds, rose-gold/copper primary, warm gold accents
- **Primary:** Rose Gold / Copper `oklch(0.50 0.13 35)` → `bg-primary`
- **CTA:** Warm Gold `oklch(0.72 0.16 55)` → `bg-brand-orange text-brand-orange-foreground`
- **6 themes:** `roseGold` (default, rootless `:root`) · `gold` ("Royal Gold & Ivory") · `emerald` ("Emerald & Gold Heritage") · `slate` ("Slate Luxury") · `pink` ("Blush Pink") · `plum` ("Orchid Plum") — non-default variants applied as `.theme-*` class on `<html>`; defined in `lib/themes.ts`; all 6 are admin-selectable
- **Headings:** `font-heading` (Cormorant Garamond via `--font-display`)
- **Body:** `font-sans` (DM Sans via `--font-dm-sans`)
- **Border radius base:** `0.75rem` (modern, rounded)
- **Status badges:** use `lib/constants/order-status.ts` (`ORDER_STATUS_COLORS`) and `Badge` `success`/`sale` variants — both token-based, never raw Tailwind colors (e.g. `bg-blue-100`)
- **Razorpay theme color:** `lib/constants/payment.ts` → `RAZORPAY_THEME_COLOR` (hex, kept in sync with `--primary`; Razorpay SDK can't parse `oklch()`)
- **Payment failures are handled inline, never by sending people to My Orders:** all Razorpay opening, dismissal, verify-retry and uncertain-outcome checking goes through `features/payments/useOrderPayment` (checkout and `/account/orders/[id]` share it). `payment.failed` is deliberately not registered (Razorpay retries in-window); only dismiss or success acts. Pending state persists in sessionStorage per user (`pendingPayment.ts`) and is cleared on logout.
- **Hero sparkles:** `features/home/HeroSparkles.tsx` — `@react-three/fiber`/`drei` `<Sparkles>`, lazy-loaded via `next/dynamic(..., { ssr: false })`, desktop-only + `prefers-reduced-motion`-gated, mounted 1.5s after initial paint (227KB gzip chunk, never in initial HTML)

## API layer pattern

Every function in `lib/api/` has a `// REAL API:` comment. Replace only the function body when wiring a real backend — signatures are locked, no callers change.

```ts
export async function getProducts(filters: ProductFilters): Promise<PaginatedResponse<Product>> {
  // REAL API: return fetch(`/api/products?...`).then(r => r.json())
  await delay(500);
  return ...; // mock
}
```

## MRP discount display

- Backend sends charged-now prices plus optional discount fields (all absent on an old backend). Never compute sale windows client-side.
- One price block: `components/common/PriceDisplay.tsx` (`card`/`pdp`/`line`/`compact`); `ProductPrice` for product-shaped data. Hidden entirely (MRP too) when percent is missing or 0. Badge is tinted-token + `text-foreground` for theme/dark contrast; do not switch it to a solid `bg-success`/`bg-destructive` fill with white text.
- Rounding helpers: `round2`, `discountPercent`, `getDisplayDiscount`, `getUnitDiscount` in `lib/utils.ts`; configurator math in `features/products/configurator/pricing.ts`.
- Savings: server `totalSavings` on checkout/confirmation/order pages (`SavingsSummary`); client-computed only in cart/drawer (`features/cart/savings.ts`). Don't add them together.
- Checkout: preview is authoritative (`features/checkout/repricing.ts`); `createOrder` sends `expectedTotal`; 409 `price_changed` -> re-preview + confirm again.
- Category pages: `/products/<category>` is static (`force-static` + ISR 60s) and must never read `searchParams`. URLs with a listing param are rewritten to `app/category-listing/[categorySlug]` (`lib/categoryListingRoutes.ts`); add any new listing param there. Both render `features/categories/CategoryListingPage.tsx`. Read pathnames through `useAppPathname()` in listing components. The first filter change crosses routes and remounts the listing; `features/products/listingHandoff.ts` keeps scroll and the filter drawer.
- Cached pages and failures: `getCategoryBySlug`/`getProductBySlug` return null only for API 404/410 and throw otherwise. Client code that must not throw uses `lookupProductBySlug`; cached listings use `getProductsOrThrow`. No Suspense around the category listing fetch.
- `app/api/revalidate/products/route.ts` revalidates pages by path (page-level product fetches have no tags), and on every call also revalidates the `categories` and `products` tags (`products` tags only the SEO listing) plus `/sitemap.xml` and `/llms.txt`. Never call `cookies()` in a layout (kills static generation).
- Tests: `npm test` (Vitest 3 + jsdom + Testing Library, `tests/`; same stack as the admin panel). Vitest 5 conflicts with the repo's `@types/node ^20` pin, so stay on 3.x.

## Sign-in panel and artwork upload

- Login flows live in `features/auth/SignInMethods.tsx`, shared by `/auth/login` and `features/auth/SignInPanel.tsx` (in-page sheet/dialog, always lazy-loaded so Firebase stays out of page bundles). reCAPTCHA elements come from `useRecaptcha` (one fresh element per verifier, never a fixed id).
- Artwork upload requires sign-in: `ArtworkUpload` holds the picked file and uploads it after sign-in. Don't remount it on auth changes.
- For a customer action that needs a token right after page load, use `ensureAccessToken()`; never treat `isAuthenticated && !token` as a guest.

## Security headers, Razorpay, idempotency

- `next.config.ts` -> `lib/security/headers.ts`: nosniff, referrer, X-Frame-Options, Permissions-Policy, enforcing `frame-ancestors 'self'` CSP, and the full CSP as **Report-Only**. Add any new third-party origin there before flipping it to enforcing.
- Razorpay `checkout.js` is NOT in the root layout: call `await loadRazorpay()` (`lib/razorpay.ts`) before `new window.Razorpay`.
- `createOrder(data, token, { idempotencyKey })`: checkout keeps one key per request body (reused only after a network error/5xx, reset on 4xx or body change).
- Default OG/Twitter image: `app/opengraph-image.tsx` / `app/twitter-image.tsx` (via `lib/seo/ogImage.tsx`).

## Key known fixes (do not regress)

| Issue | Fix |
|---|---|
| New customers could not sign up (2026-10-12) | Prod backend runs `SMS_PROVIDER=fake`, so backend-SMS OTP never arrives. All phone verification goes through Firebase (`firebaseVerifyPhone*`); `/auth/register` just redirects to `/auth/login` (keeps `?redirect=`). Do not reintroduce `sendOtp`/`register/initiate` flows |
| Hydration mismatch on cart count / auth | `useMounted` in `HeaderActions` + `MobileBottomNav` |
| Moved-product 308 and 404s returned HTTP 200 | No `loading.tsx` anywhere under `app/products/` (its Suspense shell flushes 200 before `notFound()`/`permanentRedirect()`); guarded by `tests/subcategories.test.ts` |
| Subcategories never reached the storefront | Backend `GET /categories` returns top-level only; `getCategories()` uses `?include_children=true` and `flattenCategoryTree` |
| Product-card heart could not be clicked (the card link covered it) | `WishlistButton` is a sibling of the image frame in `ProductCard`, never inside it: the frame's `will-change-transform` makes a stacking context that traps its `z-10` under the stretched link |
| Theme dropdown crash | `DropdownMenuLabel` must be inside `DropdownMenuGroup` |
| LCP image warning | `loading="eager"` on hero banner and first product gallery slide |
| `node-domexception` warning | `shadcn` is in `devDependencies` — do not move it to `dependencies` |
| Prod sitemap stayed stale on Vercel (2026-10-11) | Keep `app/sitemap.xml/route.ts`; never go back to `app/sitemap.ts` (Next 16's generated handler hard-codes `Cache-Control: public, max-age=0, must-revalidate`, suppressing ISR s-maxage) |
| Theme reverted to dark after reload on `/` (2026-10-11) | Vercel re-renders `/` with pathname `/index`; use `useAppPathname()` (maps `/index`→`/`) for pathname-conditional UI; `ColorModeSync` re-applies the stored mode after hydration recovery; default is light, no OS-dark CSS fallback |
| Sitemap missed a whole new category + its products for days (2026-10-12) | The sitemap-only catalog fetches (`getSeoCatalog`) served a stale Next data-cache entry on every ISR regeneration. They now use a per-window cache-buster (`freshnessParam()`), not `revalidate`/tags; never use `cache: "no-store"` there (makes the route dynamic and the build falls back to a 10-URL sitemap). Check `X-Sitemap-Generated-At`/`X-Sitemap-Entries` |

## Branch strategy

- `dev` → Vercel preview URL — **all development work goes here**
- `main` → production (`urgentprinters.com`) — merge from `dev` only when shipping

## Build

```bash
npm run dev          # local development
npm run build        # next build (sitemap/robots/llms.txt are runtime routes: app/sitemap.xml/route.ts, app/robots.ts, app/llms.txt/route.ts)
```

One required env var for production: `NEXT_PUBLIC_SITE_URL` (canonical origin for metadata, JSON-LD, sitemap, robots; read only via `lib/seo/site.ts`; recommended prod value `https://www.urgentprinters.com`). SEO builders live in `lib/seo/` and `lib/structured-data.ts`.

Optional: `NEXT_PUBLIC_GCR_MERCHANT_ID` (`5844943747`) enables the Google Customer Reviews opt-in on the order confirmation page (`features/checkout/GoogleCustomerReviewsOptIn.tsx`, config built by `lib/gcr.ts`); unset renders nothing.
