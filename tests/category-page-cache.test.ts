import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unstable_getResponseFromNextConfig, getRewrittenUrl, getRedirectUrl } from "next/experimental/testing/server";
import { categoryListingRedirects, categoryListingRewrites, CATEGORY_LISTING_PARAMS } from "@/lib/categoryListingRoutes";
import { normalizePathname } from "@/hooks/useAppPathname";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
  permanentRedirect: (to: string) => {
    throw new Error(`PERMANENT:${to}`);
  },
}));

const API = "http://api.test/api/v1";
const SITE = "https://www.urgentprinters.com";

const category = {
  id: 1, name: "Wedding", slug: "wedding", description: "Cards", icon_name: null, meta_title: null,
  meta_description: null, is_active: true, parent_id: null, sort_order: 0, product_count: 5,
  thumbnail_url: null, medium_url: null, banner_url: null, video_url: null, video_thumbnail_url: null,
};
const productDetail = {
  id: 7, name: "Card", slug: "card", category_id: 1, category_slug: "wedding", category_name: "Wedding",
  short_description: "A card", description: "", images: [], sizes: [], paper_types: [], finishes: [],
  sides_options: [], pricing_tiers: [], turnaround_options: [], tags: [], badge: null, rating: 0,
  review_count: 0, is_featured: false,
};

type Reply = number | "network" | "html" | { body: unknown };
const ok = (data: unknown): Reply => ({ body: { data, message: "ok" } });
const FAILURES: [string, Reply][] = [["network error", "network"], ["429", 429], ["500", 500], ["503", 503], ["unreadable 200", "html"]];

let routes: { category: Reply; categories: Reply; products: Reply; product: Reply };

function stubFetch(): void {
  vi.stubGlobal("fetch", async (input: string): Promise<Response> => {
    const path = new URL(input).pathname.replace("/api/v1", "");
    const reply = path === "/categories" ? routes.categories
      : path.startsWith("/categories/") ? routes.category
      : path === "/products" ? routes.products
      : routes.product;
    if (reply === "network") throw new TypeError("fetch failed");
    if (reply === "html") return new Response("<html>proxy</html>", { status: 200 });
    if (typeof reply === "number") return new Response(JSON.stringify({ detail: "nope" }), { status: reply });
    return new Response(JSON.stringify(reply.body), { status: 200 });
  });
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_URL", API);
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  routes = {
    category: ok(category),
    categories: ok([category]),
    products: { body: { data: [], message: "ok", meta: { page: 1, page_size: 12, total: 0, total_pages: 0 } } },
    product: ok(productDetail),
  };
  stubFetch();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const categoryPage = () => import("@/app/products/[categorySlug]/page");
const filteredPage = () => import("@/app/category-listing/[categorySlug]/page");
const productPage = () => import("@/app/products/[categorySlug]/[productSlug]/page");
const categoryProps = (sp: Record<string, string> = {}) => ({
  params: Promise.resolve({ categorySlug: "wedding" }),
  searchParams: Promise.resolve(sp),
});
const productProps = (categorySlug = "wedding") => ({ params: Promise.resolve({ categorySlug, productSlug: "card" }) });

describe("category page failures", () => {
  it.each([404, 410])("an API %i is a real not-found", async (status) => {
    routes.category = status;
    const page = await categoryPage();
    await expect(page.default(categoryProps())).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(page.generateMetadata(categoryProps())).resolves.toEqual({ title: "Category Not Found" });
    const filtered = await filteredPage();
    await expect(filtered.default(categoryProps({ sort: "newest" }))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it.each(FAILURES)("%s on the category throws from page and metadata", async (_name, reply) => {
    routes.category = reply;
    const page = await categoryPage();
    const filtered = await filteredPage();
    for (const run of [
      () => page.default(categoryProps()),
      () => page.generateMetadata(categoryProps()),
      () => filtered.default(categoryProps({ sort: "newest" })),
      () => filtered.generateMetadata(categoryProps({ sort: "newest" })),
    ]) {
      const error = await run().then(() => null, (e: Error) => e);
      expect(error).toBeInstanceOf(Error);
      expect(error?.message).not.toContain("NEXT_NOT_FOUND");
    }
  });

  it.each(FAILURES)("%s on the product list is not rendered as an empty category", async (_name, reply) => {
    routes.products = reply;
    const page = await categoryPage();
    await expect(page.default(categoryProps())).rejects.toThrow();
  });

  it("a failed category list throws instead of rendering without navigation", async () => {
    routes.categories = 500;
    const page = await categoryPage();
    await expect(page.default(categoryProps())).rejects.toThrow("Categories unavailable");
  });

  it("renders when everything answers, including a genuinely empty category", async () => {
    const page = await categoryPage();
    await expect(page.default(categoryProps())).resolves.toBeTruthy();
  });

  it("is static and needs no API at build time", async () => {
    const page = await categoryPage();
    expect(page.dynamic).toBe("force-static");
    expect(page.revalidate).toBe(60);
    await expect(page.generateStaticParams()).resolves.toEqual([]);
  });
});

describe("product page failures", () => {
  it.each([404, 410])("an API %i is a real not-found", async (status) => {
    routes.product = status;
    const page = await productPage();
    await expect(page.default(productProps())).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(page.generateMetadata(productProps())).resolves.toEqual({ title: "Product Not Found" });
  });

  it.each(FAILURES)("%s throws from page and metadata", async (_name, reply) => {
    routes.product = reply;
    const page = await productPage();
    for (const run of [() => page.default(productProps()), () => page.generateMetadata(productProps())]) {
      const error = await run().then(() => null, (e: Error) => e);
      expect(error).toBeInstanceOf(Error);
      expect(error?.message).not.toContain("NEXT_NOT_FOUND");
    }
  });

  it("a failed category list does not 404 a stale category segment", async () => {
    routes.categories = 500;
    const page = await productPage();
    await expect(page.default(productProps("old"))).rejects.toThrow("Categories unavailable");
  });

  it("a failed category list does not affect a product at its own URL", async () => {
    routes.categories = 500;
    const page = await productPage();
    await expect(page.default(productProps())).resolves.toBeTruthy();
  });
});

describe("category metadata", () => {
  const bare = `${SITE}/products/wedding`;
  const cases: [Record<string, string>, string, boolean][] = [
    [{}, bare, false],
    [{ utm_source: "ig", gclid: "1" }, bare, false],
    [{ sort: "newest" }, bare, true],
    [{ min: "5", max: "20", tags: "haldi", badge: "new" }, bare, true],
    [{ page: "2" }, `${bare}?page=2`, false],
    [{ page: "2", sort: "newest" }, bare, true],
  ];

  it.each(cases)("%j", async (sp, canonical, noindex) => {
    const filtered = await filteredPage();
    const metadata = await filtered.generateMetadata(categoryProps(sp));
    expect(metadata.title).toBe("Wedding");
    expect(metadata.alternates?.canonical).toBe(canonical);
    expect(metadata.robots).toEqual(noindex ? { index: false, follow: true } : undefined);
  });

  it("the static page matches the bare URL", async () => {
    const page = await categoryPage();
    const filtered = await filteredPage();
    expect(await page.generateMetadata(categoryProps())).toEqual(await filtered.generateMetadata(categoryProps()));
  });
});

describe("listing rewrites", () => {
  const respond = (path: string) =>
    unstable_getResponseFromNextConfig({
      url: `${SITE}${path}`,
      nextConfig: {
        redirects: async () => categoryListingRedirects(),
        rewrites: async () => ({ beforeFiles: categoryListingRewrites(), afterFiles: [], fallback: [] }),
      },
    });
  const rewritten = async (path: string) => {
    const url = getRewrittenUrl(await respond(path));
    return url ? new URL(url).pathname : null;
  };

  it.each(CATEGORY_LISTING_PARAMS)("?%s goes to the dynamic route", async (key) => {
    expect(await rewritten(`/products/wedding?${key}=x`)).toBe("/category-listing/wedding");
    expect(await rewritten(`/products/wedding?utm_source=ig&${key}=x`)).toBe("/category-listing/wedding");
  });

  it.each([
    "/products/wedding",
    "/products/wedding?utm_source=ig&utm_campaign=x&gclid=1&fbclid=2",
    "/products/wedding?category=other",
    "/products/wedding?sort=",
    "/products?sort=newest",
    "/products/wedding/card?sort=newest",
  ])("%s is served as is", async (path) => {
    expect(await rewritten(path)).toBeNull();
  });

  it("redirects direct requests for the internal route to the public URL", async () => {
    const response = await respond("/category-listing/wedding?sort=newest");
    expect(response.status).toBe(308);
    expect(getRedirectUrl(response)).toBe(`${SITE}/products/wedding?sort=newest`);
  });

  it("client pathname logic sees the public path", () => {
    expect(normalizePathname("/category-listing/wedding")).toBe("/products/wedding");
    expect(normalizePathname("/products/wedding")).toBe("/products/wedding");
  });
});
