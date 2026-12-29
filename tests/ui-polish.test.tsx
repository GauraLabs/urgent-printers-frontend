import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/account" }));

import { AccountNav } from "@/features/account/AccountNav";
import { useAuthStore } from "@/features/auth/store";
import { WishlistButton } from "@/features/products/WishlistButton";
import { ProductCard } from "@/features/products/ProductCard";
import type { CardProduct } from "@/features/products/cardProduct";
import { getPopularSearches } from "@/lib/api/search";
import { LOGOUT_TIMEOUT_MS } from "@/lib/api/auth";
import * as session from "@/lib/api/refreshSession";
import { buildOrganizationJsonLd } from "@/lib/structured-data";
import { INSTAGRAM_URL } from "@/lib/seo/site";
import { withFallbackSearches, FALLBACK_POPULAR_SEARCHES } from "@/lib/constants/popularSearches";

function ok(data: unknown): Response {
  return new Response(JSON.stringify({ data, message: "ok" }), { status: 200 });
}

beforeEach(() => {
  nav.replace.mockClear();
  useAuthStore.setState({ isAuthenticated: true, token: "t", _isHydrated: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Sign Out", () => {
  function pendingFetch() {
    let settle: (r: Response) => void = () => {};
    const fetchMock = vi.fn(() => new Promise<Response>((r) => { settle = r; }));
    vi.stubGlobal("fetch", fetchMock);
    return { fetchMock, respond: (r: Response) => settle(r) };
  }

  it("shows a busy, disabled state and sends one request for a double click", async () => {
    const broadcast = vi.spyOn(session, "broadcastLogout");
    const { fetchMock, respond } = pendingFetch();
    render(<AccountNav />);
    const button = screen.getByRole("button", { name: "Sign Out" });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(button.textContent).toBe("Signing out\u2026");
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => respond(ok(null)));
    expect(button.textContent).toBe("Signing out\u2026");
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(nav.replace).toHaveBeenCalledWith("/");
    expect(broadcast).toHaveBeenCalledTimes(1);
  });

  it("finishes the local sign-out and tells other tabs when the server hangs", async () => {
    vi.useFakeTimers();
    const broadcast = vi.spyOn(session, "broadcastLogout");
    pendingFetch();
    render(<AccountNav />);
    fireEvent.click(screen.getByRole("button", { name: "Sign Out" }));

    await act(() => vi.advanceTimersByTimeAsync(LOGOUT_TIMEOUT_MS - 1));
    expect(useAuthStore.getState().isAuthenticated).toBe(true);

    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(nav.replace).toHaveBeenCalledWith("/");
    expect(broadcast).toHaveBeenCalledTimes(1);
  });

  it("still signs the device out when the server call fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    render(<AccountNav />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign Out" })));
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });
});

describe("WishlistButton", () => {
  it("keeps a 44px labelled tap target around a smaller circle", () => {
    render(<WishlistButton productId="1" productSlug="s" productName="n" productImage="i" />);
    const button = screen.getByRole("button", { name: "Add to wishlist" });
    expect(button.className).toContain("h-11 w-11");
    expect((button.firstElementChild as HTMLElement).className).toContain("h-8 w-8 md:h-9 md:w-9");
    fireEvent.click(button);
    expect(screen.getByRole("button", { name: "Remove from wishlist" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("ProductCard heart", () => {
  it("sits outside the image frame, so the card link cannot cover it", () => {
    const product = {
      id: "1", slug: "s", name: "Card", images: ["/a.png"], categorySlug: "c", categoryName: "C",
      shortDescription: "", averageRating: 0, reviewCount: 0, basePrice: 10, inStock: true, tags: [], pricingTiers: [],
    } as unknown as CardProduct;
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    render(<ProductCard product={product} />);
    const button = screen.getByRole("button", { name: /wishlist/ });
    expect(button.parentElement?.tagName).toBe("ARTICLE");
  });
});

describe("Instagram link", () => {
  it("is the current profile, without tracking parameters", () => {
    expect(INSTAGRAM_URL).toBe("https://www.instagram.com/urgent.printerss");
    expect(JSON.stringify(buildOrganizationJsonLd())).toContain(`"${INSTAGRAM_URL}"`);
  });
});

describe("popular searches", () => {
  async function fetched(terms: string[]): Promise<string[]> {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test");
    vi.stubGlobal("fetch", vi.fn(async () => ok(terms)));
    return getPopularSearches();
  }

  it("keeps ordinary terms in any script", async () => {
    const terms = ["wedding", "tri-fold brochures", "a5 flyers", "Mr & Mrs", "bride's card", "शादी के कार्ड", "1,000 cards / 2+ sides."];
    expect(await fetched(terms)).toEqual(terms);
  });

  it("drops injected and over-long terms", async () => {
    const terms = [
      "<script>alert(1)</script>",
      "business cards' union all select null,null,'rhfydyaxwnhgoslkxrhsndkmfounziev'-- 7b87by",
      "cards\" onmouseover=x",
      "a".repeat(41),
      "   ",
    ];
    expect(await fetched(terms)).toEqual([]);
  });
});

describe("popular search top-up", () => {
  it("keeps backend terms first and skips fallbacks that repeat them", () => {
    expect(withFallbackSearches(["envelope", "STICKER"])).toEqual(["envelope", "STICKER", "Petal Cone", "Gift Tag", "Welcome Board"]);
  });

  it("uses the fallbacks alone when the backend has nothing", () => {
    expect(withFallbackSearches([])).toEqual(FALLBACK_POPULAR_SEARCHES);
  });

  it("shows at most six, without case duplicates", () => {
    const terms = ["a1", "A1", "b", "c", "d", "e", "f", "g"];
    expect(withFallbackSearches(terms)).toEqual(["a1", "b", "c", "d", "e", "f"]);
  });
});
