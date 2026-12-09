import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CartItem } from "@/types";

const filters = vi.hoisted(() => ({ tags: [] as string[] }));
vi.mock("@/features/products/useProductFilters", () => ({
  useProductFilters: () => ({
    current: { minPrice: "", maxPrice: "", tags: filters.tags, badge: undefined, category: undefined },
    setCategory: vi.fn(), setPriceRange: vi.fn(), toggleTag: vi.fn(), setBadge: vi.fn(), clearAll: vi.fn(), activeCount: 0,
  }),
}));
vi.mock("@/lib/api", () => ({ validateCoupon: vi.fn() }));
vi.mock("@/features/cart/CartDrawerItem", () => ({ CartDrawerItem: () => <div>line</div> }));

import { FilterControls } from "@/features/products/FilterControls";
import { CartDrawer } from "@/features/cart/CartDrawer";
import { useCartStore } from "@/features/cart/store";

const line = (id: string): CartItem => ({
  cartItemId: id, product: { id, slug: id, name: id, images: [], categoryName: "", categorySlug: "" },
  config: { quantity: 50, turnaroundId: "std", turnaroundLabel: "S", turnaroundExtraCost: 0 },
  pricePerUnit: 20, totalPrice: 1000,
} as CartItem);

describe("cart drawer keeps its footer on screen", () => {
  beforeEach(() => {
    useCartStore.setState({ items: ["a", "b", "c", "d", "e", "f"].map(line), isOpen: true, appliedCoupon: null });
  });

  it("the item list can shrink (min-h-0) and the footer never does, so the button is always reachable", () => {
    render(<CartDrawer />);
    const popup = document.querySelector("[data-slot=sheet-content]") as HTMLElement;
    const list = document.querySelector("[data-slot=scroll-area]") as HTMLElement;
    const link = screen.getByRole("link", { name: /View Full Cart/ });
    const footer = link.parentElement as HTMLElement;
    expect(list.className).toMatch(/\bmin-h-0\b/);
    expect(list.className).toMatch(/\bflex-1\b/);
    expect(footer.className).toMatch(/\bshrink-0\b/);
    expect(footer.className).toContain("env(safe-area-inset-bottom)");
    // dvh, not vh: mobile browser bars must not push the footer off-screen.
    expect(popup.className).toContain("data-[side=right]:h-dvh");
    expect(popup.className).toContain("data-[side=right]:max-h-dvh");
  });
});

describe("filters", () => {
  it("collapses a long tag list, and never hides a selected tag", async () => {
    filters.tags = [];
    const user = userEvent.setup();
    const { unmount } = render(<FilterControls categories={[]} showCategoryFilter={false} />);
    expect(screen.queryByLabelText("Shagun")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show all 8 tags" }));
    expect(screen.getByLabelText("Shagun")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show less" }));
    expect(screen.queryByLabelText("Shagun")).toBeNull();
    unmount();

    filters.tags = ["shagun"];
    render(<FilterControls categories={[]} showCategoryFilter={false} />);
    expect(screen.getByLabelText("Shagun")).toBeChecked();
  });

  it("the desktop sidebar is sticky under the header with its own scroll, and the sheet pins its actions", () => {
    const shell = readFileSync("features/products/ProductsPageShell.tsx", "utf8");
    expect(shell).toMatch(/sticky top-20 max-h-\[calc\(100dvh-6rem\)\] overflow-y-auto overscroll-contain/);
    const drawer = readFileSync("features/products/FiltersDrawer.tsx", "utf8");
    expect(drawer).toContain("max-h-[85dvh]");
    expect(drawer).toContain("flex-1 min-h-0 overflow-y-auto overscroll-contain");
    expect(drawer).toContain("Show results");
    expect(drawer).toContain("env(safe-area-inset-bottom)");
  });
});

// ── Theme contrast: every theme, light and dark, parsed from the real stylesheet ──
const css = readFileSync("app/globals.css", "utf8");

function oklchToRgb(value: string): [number, number, number] {
  const m = /oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(value);
  if (!m) throw new Error(`not oklch: ${value}`);
  const [L, C, H] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s];
  const enc = (x: number) => Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
  return [enc(lin[0]), enc(lin[1]), enc(lin[2])];
}
const luminance = ([r, g, b]: [number, number, number]) => {
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (x: [number, number, number], y: [number, number, number]) => {
  const [hi, lo] = [Math.max(luminance(x), luminance(y)), Math.min(luminance(x), luminance(y))];
  return (hi + 0.05) / (lo + 0.05);
};

function blocks(): Map<string, Record<string, string>> {
  const out = new Map<string, Record<string, string>>();
  for (const m of css.matchAll(/(?:^|\n)([^{}\n]+)\{([^{}]*)\}/g)) {
    const vars: Record<string, string> = {};
    for (const v of m[2].matchAll(/--([\w-]+):\s*(oklch\([^;]+\));/g)) vars[v[1]] = v[2];
    if (Object.keys(vars).length) out.set(m[1].trim(), { ...(out.get(m[1].trim()) ?? {}), ...vars });
  }
  return out;
}
const B = blocks();
const THEMES: Record<string, [string, string]> = {
  rose: [":root", ".dark"],
  gold: [".theme-gold", ".theme-gold.dark, .theme-gold .dark"],
  emerald: [".theme-emerald", ".theme-emerald.dark, .theme-emerald .dark"],
  slate: [".theme-slate", ".theme-slate.dark, .theme-slate .dark"],
  pink: [".theme-pink", ".theme-pink.dark, .theme-pink .dark"],
  plum: [".theme-plum", ".theme-plum.dark, .theme-plum .dark"],
};
function tokens(theme: string, mode: "light" | "dark"): Record<string, string> {
  const [light, dark] = THEMES[theme];
  const t = { ...B.get(":root")! };
  if (mode === "dark") Object.assign(t, B.get(".dark"));
  if (theme !== "rose") Object.assign(t, B.get(light));
  if (mode === "dark" && theme !== "rose") Object.assign(t, B.get(dark));
  return t;
}

describe("theme contrast (WCAG AA 4.5:1)", () => {
  const cases = Object.keys(THEMES).flatMap((theme) => (["light", "dark"] as const).map((mode) => [theme, mode] as const));

  it.each(cases)("%s %s: link/primary text on page, card and muted surfaces; primary button label; body and muted text", (theme, mode) => {
    const t = tokens(theme, mode);
    const rgb = (k: string) => oklchToRgb(t[k]);
    for (const surface of ["background", "card", "muted"]) {
      expect(contrast(rgb("primary"), rgb(surface)), `primary on ${surface}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(rgb("muted-foreground"), rgb(surface)), `muted-foreground on ${surface}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(rgb("foreground"), rgb(surface)), `foreground on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(rgb("primary-foreground"), rgb("primary")), "primary button label").toBeGreaterThanOrEqual(4.5);
  });

  it("prose (policy pages, descriptions) takes its link and text colours from the theme, not the plugin's fixed greys", () => {
    const prose = /\n\.prose \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(prose).toMatch(/--tw-prose-links:\s*var\(--link, var\(--primary\)\)/);
    expect(prose).toMatch(/--tw-prose-body:\s*var\(--foreground\)/);
    expect(prose).toMatch(/--tw-prose-headings:\s*var\(--foreground\)/);
    // Unlayered, so it also beats prose-invert.
    expect(css.indexOf("\n.prose {")).toBeGreaterThan(css.lastIndexOf("@layer utilities"));
  });
});
