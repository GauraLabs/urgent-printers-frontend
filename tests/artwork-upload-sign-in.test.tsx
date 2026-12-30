import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";

vi.hoisted(() => { process.env.NEXT_PUBLIC_API_URL = "http://api.test"; });

const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const nav = vi.hoisted(() => ({ replace: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const firebase = vi.hoisted(() => ({ verifiers: [] as { element: HTMLElement; cleared: boolean }[] }));
vi.mock("firebase/auth", () => ({
  RecaptchaVerifier: class {
    cleared = false;
    constructor(_auth: unknown, public element: HTMLElement) { firebase.verifiers.push(this); }
    clear() { this.cleared = true; }
  },
  signInWithPhoneNumber: vi.fn(async () => ({ confirm: async () => ({ user: { getIdToken: async () => "fb-token" } }) })),
}));
vi.mock("@/lib/firebase", () => ({ getFirebaseAuth: () => ({}), getAuthErrorMessage: (_e: unknown, fallback: string) => fallback }));

import { ArtworkUpload } from "@/features/products/artwork/ArtworkUpload";
import { ForgotPasswordForm } from "@/features/auth/ForgotPasswordForm";
import { useAuthStore } from "@/features/auth/store";
import LoginPage from "@/app/auth/login/page";
import { mapUserForTest } from "./fixtures/user";
import { ProductDetailClient } from "@/features/products/ProductDetailClient";
import { PdpStateProvider } from "@/features/products/PdpStateContext";
import { CartSyncProvider } from "@/features/cart/CartSyncProvider";
import { useCartStore } from "@/features/cart/store";
import type { Product } from "@/types";

const backendUser = { id: "1", email: "a@b.com", firstName: "Test", lastName: "User", phone: null, avatarUrl: null, createdAt: "2026-01-01" };

interface Call { method: string; path: string; headers: Record<string, string> }
type Reply = () => Response | Promise<Response>;

const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status });
const presigned: Reply = () => json(201, { data: { upload_url: "http://r2.test/put", file_key: "artworks/1/abc/art.png", expires_in: 900 } });

let calls: Call[];
let replies: Record<string, Reply[]>;

// Each path answers with its queued replies in order; the last one repeats.
function reply(path: string, ...queue: Reply[]): void {
  replies[path] = queue;
}
const called = (path: string): Call[] => calls.filter((c) => c.path === path);

beforeEach(() => {
  calls = [];
  replies = {};
  firebase.verifiers.length = 0;
  nav.replace.mockReset();
  nav.search = "";
  reply("/artwork/presign", presigned);
  reply("/put", () => new Response(null, { status: 200 }));
  reply("/auth/login", () => json(200, { data: { user: backendUser, token: "fresh", isNewUser: false } }));
  reply("/auth/refresh", () => json(401, { message: "no session" }));
  reply("/auth/me", () => json(200, { data: backendUser }));
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const path = new URL(input).pathname;
    calls.push({ method: init?.method ?? "GET", path, headers: (init?.headers ?? {}) as Record<string, string> });
    const queue = replies[path];
    if (!queue) throw new Error(`Unexpected request ${path}`);
    return (queue.length > 1 ? queue.shift()! : queue[0])();
  }));
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
  useAuthStore.setState({ user: null, token: null, isAuthenticated: false, _isHydrated: true });
});
afterEach(() => vi.unstubAllGlobals());

const png = new File(["x"], "art.png", { type: "image/png" });
const signedIn = () => useAuthStore.setState({ user: mapUserForTest({}), token: "tok", isAuthenticated: true });
const uploadBox = () => screen.getByRole("button", { name: /upload artwork|drag & drop|choose your file/i });
const fileInput = (container: HTMLElement) => container.querySelector('input[type="file"]') as HTMLInputElement;

function drop(file: File): void {
  fireEvent.drop(uploadBox(), {
    dataTransfer: { files: [file], items: [{ kind: "file", type: file.type, getAsFile: () => file }], types: ["Files"] },
  });
}

async function signInByEmail(user: UserEvent): Promise<void> {
  const panel = await screen.findByRole("dialog");
  await user.click(within(panel).getByRole("button", { name: "Email" }));
  await user.type(within(panel).getByLabelText(/email address/i), "a@b.com");
  await user.type(within(panel).getByLabelText(/^password/i), "password123");
  await user.click(within(panel).getByRole("button", { name: "Sign In" }));
}

const noRawErrors = () => expect(document.body.textContent).not.toMatch(/API \d{3}|\/artwork\/presign/);

describe("guest", () => {
  it("sees the hint, and tapping opens the panel instead of uploading", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ArtworkUpload onChange={onChange} />);
    expect(screen.getAllByText("Sign in to upload").length).toBeGreaterThan(0);
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(uploadBox());
    expect(await screen.findByRole("dialog")).toHaveAccessibleName("Sign in to upload");
    expect(calls).toEqual([]);

    await signInByEmail(user);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(uploadBox()).toHaveTextContent("Choose your file");
    await waitFor(() => expect(uploadBox()).toHaveFocus());
    expect(called("/artwork/presign")).toHaveLength(0);
  });

  it("opens the panel from the keyboard", async () => {
    const user = userEvent.setup();
    render(<ArtworkUpload />);
    uploadBox().focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("keeps a dropped file and uploads it exactly once after sign-in", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ArtworkUpload onChange={onChange} />);
    drop(png);
    expect(await screen.findByRole("dialog")).toHaveTextContent("art.png is ready");
    expect(calls).toEqual([]);

    await signInByEmail(user);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("artworks/1/abc/art.png", "art.png"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(called("/artwork/presign")).toHaveLength(1);
    expect(called("/artwork/presign")[0].headers.Authorization).toBe("Bearer fresh");
    expect(called("/put")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("art.png uploaded.");
    useAuthStore.getState().setToken("rotated");
    expect(called("/artwork/presign")).toHaveLength(1);
  });

  it("can dismiss the panel, keeps the file, and can remove it", async () => {
    const user = userEvent.setup();
    render(<ArtworkUpload />);
    drop(png);
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Sign in to finish uploading")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toHaveFocus());

    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(screen.getByRole("button", { name: "Remove file" }));
    expect(screen.queryByText("art.png")).toBeNull();
    signedIn();
    expect(calls).toEqual([]);
  });

  it("finishes a new customer's phone sign-up in the panel and only then uploads", async () => {
    const user = userEvent.setup();
    reply("/auth/firebase-phone-verify", () => json(200, { data: { user: backendUser, token: "new-token", isNewUser: true } }));
    render(<ArtworkUpload />);
    drop(png);
    const panel = await screen.findByRole("dialog");
    await user.type(within(panel).getByLabelText(/mobile number/i), "9876543210");
    await user.click(within(panel).getByRole("button", { name: "Send OTP" }));
    const first = await within(panel).findByLabelText("OTP digit 1");
    await waitFor(() => expect(first).toHaveFocus());
    await user.click(first);
    await user.paste("123456");

    await user.type(await within(panel).findByLabelText(/first name/i), "Test");
    expect(called("/artwork/presign")).toHaveLength(0);
    await user.type(within(panel).getByLabelText(/last name/i), "User");
    await user.click(within(panel).getByRole("button", { name: "Complete Sign Up" }));

    await waitFor(() => expect(called("/put")).toHaveLength(1));
    expect(called("/artwork/presign")[0].headers.Authorization).toBe("Bearer new-token");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(firebase.verifiers).toHaveLength(1);
    expect(firebase.verifiers[0].cleared).toBe(true);
    expect(firebase.verifiers[0].element.isConnected).toBe(false);
  });

  it("uses a fresh reCAPTCHA element after the panel is closed and reopened", async () => {
    const user = userEvent.setup();
    render(<ArtworkUpload />);
    for (let attempt = 0; attempt < 2; attempt++) {
      await user.click(attempt === 0 ? uploadBox() : screen.getByRole("button", { name: /drag & drop|upload artwork/i }));
      const panel = await screen.findByRole("dialog");
      await user.type(within(panel).getByLabelText(/mobile number/i), "9876543210");
      await user.click(within(panel).getByRole("button", { name: "Send OTP" }));
      await within(panel).findByLabelText("OTP digit 1");
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
    expect(firebase.verifiers).toHaveLength(2);
    expect(firebase.verifiers[0].element).not.toBe(firebase.verifiers[1].element);
    expect(firebase.verifiers.every((v) => v.cleared && !v.element.isConnected)).toBe(true);
  });
});

describe("signed-in customer", () => {
  it("is never prompted while the session is still being restored", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    reply("/auth/refresh", () => json(200, { data: { access_token: "restored" } }));
    useAuthStore.setState({ isAuthenticated: true, token: null });
    const { container } = render(<ArtworkUpload onChange={onChange} />);
    await user.upload(fileInput(container), png);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(called("/artwork/presign")[0].headers.Authorization).toBe("Bearer restored");
  });

  it("refreshes an expired token and retries once, silently", async () => {
    const onChange = vi.fn();
    reply("/artwork/presign", () => json(401, { message: "expired" }), presigned);
    reply("/auth/refresh", () => json(200, { data: { access_token: "renewed" } }));
    signedIn();
    render(<ArtworkUpload onChange={onChange} />);
    drop(png);
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(called("/auth/refresh")).toHaveLength(1);
    expect(called("/artwork/presign")).toHaveLength(2);
    expect(called("/artwork/presign")[1].headers.Authorization).toBe("Bearer renewed");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks to sign in again only when the refresh is rejected, keeping the file", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    reply("/artwork/presign", () => json(401, { message: "expired" }), presigned);
    signedIn();
    render(<ArtworkUpload onChange={onChange} />);
    drop(png);
    expect(await screen.findByRole("dialog")).toHaveAccessibleName("Sign in again");
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    await signInByEmail(user);
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(called("/artwork/presign")).toHaveLength(2);
    noRawErrors();
  });

  it("offers a retry, not a sign-in, when the network fails", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    reply("/artwork/presign", () => json(401, { message: "expired" }), () => json(401, { message: "expired" }), presigned);
    reply("/auth/refresh", () => Promise.reject(new TypeError("offline")), () => json(200, { data: { access_token: "renewed" } }));
    signedIn();
    render(<ArtworkUpload onChange={onChange} />);
    drop(png);
    expect(await screen.findByRole("alert")).toHaveTextContent("Check your connection");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
  });

  it("keeps the file when the storage upload fails", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    reply("/put", () => new Response(null, { status: 403 }), () => new Response(null, { status: 200 }));
    signedIn();
    render(<ArtworkUpload onChange={onChange} />);
    drop(png);
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't upload your file");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
  });

  it("shows the daily limit message", async () => {
    const message = "You've reached today's upload limit. Please try again tomorrow.";
    reply("/artwork/presign", () => json(429, { error: "upload_limit_reached", message }));
    signedIn();
    render(<ArtworkUpload />);
    drop(png);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it.each([
    [429, { error: "Rate limit exceeded: 30 per 1 minute" }, "Too many uploads just now"],
    [422, { detail: [{ loc: ["body", "mime_type"], msg: "Value error, Unsupported file type: x" }] }, "We couldn't accept this file"],
    [500, {}, "We couldn't upload your file"],
  ])("never shows raw text for a %i", async (status, body, shown) => {
    reply("/artwork/presign", () => json(status, body));
    signedIn();
    render(<ArtworkUpload />);
    drop(png);
    expect(await screen.findByRole("alert")).toHaveTextContent(shown);
    noRawErrors();
  });

  it.each([
    ["design.psd", "", "image/vnd.adobe.photoshop"],
    ["design.ai", "application/illustrator", "application/postscript"],
    ["design.ai", "application/pdf", "application/pdf"],
  ])("sends %s reported as '%s' with the type the server accepts", async (name, type, sent) => {
    signedIn();
    render(<ArtworkUpload />);
    drop(new File(["x"], name, { type }));
    await waitFor(() => expect(called("/put")).toHaveLength(1));
    const body = vi.mocked(fetch).mock.calls.find(([url]) => String(url).endsWith("/artwork/presign"))![1]!.body as string;
    expect(JSON.parse(body).mime_type).toBe(sent);
    expect(called("/put")[0].headers["Content-Type"]).toBe(sent);
  });

  it("explains a rejected file type in plain words", async () => {
    signedIn();
    render(<ArtworkUpload />);
    drop(new File(["x"], "notes.txt", { type: "text/plain" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Please choose a PDF, AI, PSD, PNG or JPG file.");
    expect(calls).toEqual([]);
  });
});

describe("login page", () => {
  it.each([
    ["redirect=%2Fcart", "/cart"],
    ["redirect=https%3A%2F%2Fevil.com", "/account"],
  ])("signs in and follows %s", async (search, target) => {
    const user = userEvent.setup();
    nav.search = search;
    render(<LoginPage />);
    await user.click(screen.getByRole("button", { name: "Email" }));
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/auth/forgot-password");
    await user.type(screen.getByLabelText(/email address/i), "a@b.com");
    await user.type(screen.getByLabelText(/^password/i), "password123");
    await user.click(screen.getByRole("button", { name: "Sign In" }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith(target));
  });

  it("forgot password keeps the way back to the product", () => {
    window.history.pushState(null, "", "/auth/forgot-password?redirect=%2Fproducts%2Fa%2Fb");
    render(<ForgotPasswordForm />);
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/auth/login?redirect=%2Fproducts%2Fa%2Fb");
    window.history.pushState(null, "", "/");
  });
});

describe("product page", () => {
  const product = {
    id: "1", slug: "card", name: "Card", categorySlug: "cards", categoryName: "Cards", images: [], thumbnailUrl: "",
    customizationMode: "both", templateFields: [{ id: "names", label: "Couple names", type: "text", required: false }],
    printSpec: { sizes: [], papers: [], finishes: [], sides: [], minDpi: 300, bleedMm: 3 },
    pricingTiers: [{ quantity: 50, pricePerUnit: 12 }, { quantity: 100, pricePerUnit: 10 }],
    turnaroundOptions: [{ id: "standard", label: "Standard", businessDays: 5, extraCost: 0 }],
    inStock: true,
  } as unknown as Product;

  it("keeps the personalisation and quantity through sign-in and the cart merge", async () => {
    window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as unknown as typeof window.matchMedia;
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} });
    const user = userEvent.setup();
    reply("/cart", () => json(200, { data: { items: [] } }));
    reply("/cart/sync", () => json(200, { data: { items: [] } }));
    render(
      <CartSyncProvider>
        <PdpStateProvider initialTotal={600}>
          <ProductDetailClient product={product} />
        </PdpStateProvider>
      </CartSyncProvider>
    );
    const names = screen.getByLabelText(/couple names/i);
    await user.type(names, "Asha & Ravi");
    const quantity = screen.getByLabelText("Quantity");
    await user.clear(quantity);
    await user.type(quantity, "75");
    await user.tab();

    drop(png);
    await signInByEmail(user);
    await waitFor(() => expect(called("/put")).toHaveLength(1));
    await waitFor(() => expect(called("/cart").length).toBeGreaterThan(0));
    expect(screen.getByLabelText(/couple names/i)).toBe(names);
    expect(names).toHaveValue("Asha & Ravi");
    expect(quantity).toHaveValue("75");
    await user.click(screen.getAllByRole("button", { name: /add to cart/i })[0]);
    expect(useCartStore.getState().items[0].config).toMatchObject({
      quantity: 75, artworkFileKey: "artworks/1/abc/art.png", templateData: { names: "Asha & Ravi" },
    });
  });
});
