// Imported by next.config.ts, so keep it free of path aliases and runtime dependencies.

/** Query params that change what a category page renders. Anything else (utm_*, gclid, fbclid) gets the static page. */
export const CATEGORY_LISTING_PARAMS = ["sort", "min", "max", "tags", "badge", "page", "q"] as const;

export const CATEGORY_LISTING_PREFIX = "/category-listing";

/** beforeFiles: must win over the static page at the same path. */
export function categoryListingRewrites() {
  return CATEGORY_LISTING_PARAMS.map((key) => ({
    source: "/products/:categorySlug",
    has: [{ type: "query" as const, key }],
    destination: `${CATEGORY_LISTING_PREFIX}/:categorySlug`,
  }));
}

/** Redirects only match the incoming URL, never a rewrite destination, so this hides the internal route. */
export function categoryListingRedirects() {
  return [
    {
      source: `${CATEGORY_LISTING_PREFIX}/:categorySlug`,
      destination: "/products/:categorySlug",
      permanent: true,
    },
  ];
}
