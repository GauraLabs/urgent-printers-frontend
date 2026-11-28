import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({ updateProfile: vi.fn() }));
vi.mock("@/lib/api/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/api/auth")>()), updateProfile: api.updateProfile }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import { AddEmailPrompt } from "@/features/account/AddEmailPrompt";
import { useAuthStore } from "@/features/auth/store";
import { ApiError } from "@/lib/api/client";
import * as authApi from "@/lib/api/auth";
import type { User } from "@/types";

const phoneOnly = { id: "1", firstName: "Asha", lastName: "Rao", phone: "+919876543210", createdAt: "2026-01-01" } as User;

function type(value: string) {
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value } });
}
function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Save email" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: phoneOnly, token: "tok", isAuthenticated: true });
});

describe("AddEmailPrompt visibility", () => {
  it("shows for a phone-only customer, with the double-check hint", async () => {
    render(<AddEmailPrompt />);
    expect(await screen.findByLabelText("Email address")).toBeTruthy();
    expect(screen.getByText(/double-check your email/i)).toBeTruthy();
  });
  it("shows for an empty-string email", async () => {
    useAuthStore.setState({ user: { ...phoneOnly, email: "" } });
    render(<AddEmailPrompt />);
    expect(await screen.findByLabelText("Email address")).toBeTruthy();
  });
  it("is hidden when the customer already has an email", async () => {
    useAuthStore.setState({ user: { ...phoneOnly, email: "a@x.in" } });
    const { container } = render(<AddEmailPrompt />);
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
  it("is hidden when logged out", async () => {
    useAuthStore.setState({ user: null });
    const { container } = render(<AddEmailPrompt />);
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
});

describe("AddEmailPrompt saving", () => {
  it("rejects a malformed email client-side without calling the API", async () => {
    render(<AddEmailPrompt />);
    await screen.findByLabelText("Email address");
    type("not-an-email");
    submit();
    expect((await screen.findByRole("alert")).textContent).toMatch(/valid email/i);
    expect(api.updateProfile).not.toHaveBeenCalled();
  });

  it("sends only the normalised email, updates the store and hides itself", async () => {
    api.updateProfile.mockResolvedValue({ ...phoneOnly, email: "you@example.com" });
    const { container } = render(<AddEmailPrompt />);
    await screen.findByLabelText("Email address");
    type("  You@Example.com ");
    submit();
    await waitFor(() => expect(useAuthStore.getState().user?.email).toBe("you@example.com"));
    expect(api.updateProfile).toHaveBeenCalledWith("tok", { email: "you@example.com" });
    expect(useAuthStore.getState().user?.phone).toBe("+919876543210");
    expect(toast.success).toHaveBeenCalledWith("Saved. We'll email your order updates to you@example.com.");
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });

  it("shows the server message on 409 email_in_use and stays visible", async () => {
    api.updateProfile.mockRejectedValue(new ApiError("This email can't be used. Try a different one.", 409, "email_in_use"));
    render(<AddEmailPrompt />);
    await screen.findByLabelText("Email address");
    type("taken@example.com");
    submit();
    expect((await screen.findByRole("alert")).textContent).toContain("This email can't be used. Try a different one.");
    expect(useAuthStore.getState().user?.email).toBeUndefined();
  });

  it("shows a try-again-later message on 429", async () => {
    api.updateProfile.mockRejectedValue(new ApiError("Rate limit exceeded", 429));
    render(<AddEmailPrompt />);
    await screen.findByLabelText("Email address");
    type("a@example.com");
    submit();
    expect((await screen.findByRole("alert")).textContent).toMatch(/try again later/i);
  });

  it("shows a validation message on a server 422", async () => {
    api.updateProfile.mockRejectedValue(new ApiError("Email: value is not a valid email address", 422));
    render(<AddEmailPrompt />);
    await screen.findByLabelText("Email address");
    type("a@example.com");
    submit();
    expect((await screen.findByRole("alert")).textContent).toMatch(/valid email/i);
  });
});

describe("AddEmailPrompt never blocks the page around it", () => {
  it("leaves a sibling action usable with an empty field and after a failed save", async () => {
    api.updateProfile.mockRejectedValue(new ApiError("boom", 500));
    const onPlace = vi.fn();
    render(
      <div>
        <AddEmailPrompt />
        <button onClick={onPlace}>Place order</button>
      </div>
    );
    await screen.findByLabelText("Email address");
    expect((screen.getByLabelText("Email address") as HTMLInputElement).required).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    expect(onPlace).toHaveBeenCalledTimes(1);
    type("a@example.com");
    submit();
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    expect(onPlace).toHaveBeenCalledTimes(2);
  });
});

describe("addEmailErrorMessage / updateProfile contract", () => {
  const real = authApi.addEmailErrorMessage;
  it("prefers the server message for email_in_use and falls back to the canned one", () => {
    expect(real(new ApiError("custom", 409, "email_in_use"))).toBe("custom");
    expect(real(new ApiError("", 409, "email_in_use"))).toBe(authApi.ADD_EMAIL_MESSAGES.inUse);
    expect(real(new Error("x"))).toBe(authApi.ADD_EMAIL_MESSAGES.generic);
  });

  describe("real updateProfile over fetch", () => {
    afterEach(() => vi.unstubAllGlobals());
    it("PATCHes only the email and surfaces the 409 `error` code", async () => {
      const actual = await vi.importActual<typeof import("@/lib/api/auth")>("@/lib/api/auth");
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ status: 409, error: "email_in_use", message: "This email can't be used. Try a different one." }), { status: 409 })
      );
      vi.stubGlobal("fetch", fetchMock);
      const err = await actual.updateProfile("tok", { email: "a@b.com" }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).code).toBe("email_in_use");
      expect((err as ApiError).message).toBe("This email can't be used. Try a different one.");
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toContain("/auth/me");
      expect(init.method).toBe("PATCH");
      expect(JSON.parse(init.body as string)).toEqual({ email: "a@b.com" });
    });
  });
});
