import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api/client";

const api = vi.hoisted(() => ({ updateProfile: vi.fn() }));
vi.mock("@/lib/api/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/api/auth")>()), updateProfile: api.updateProfile }));

import { WhatsAppOptInCard } from "@/features/checkout/WhatsAppOptInCard";
import { useAuthStore } from "@/features/auth/store";
import type { User } from "@/types";

const base = { id: "1", firstName: "Asha", lastName: "Rao", phone: "+91 9876543210", createdAt: "2026-01-01", whatsappOptIn: false, whatsappOptedOutAt: null } as User;
const BTN = /Turn on WhatsApp updates/;

function setAuth(user: User | null, hydrated = true) {
  useAuthStore.setState({ user, token: user ? "t" : null, isAuthenticated: Boolean(user), _isHydrated: hydrated });
}

describe("WhatsAppOptInCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setAuth(base);
  });

  it("shows for a logged-in phone user who has not opted in", () => {
    render(<WhatsAppOptInCard />);
    expect(screen.getByText("Get order updates on WhatsApp")).toBeInTheDocument();
    expect(screen.getByText(/Urgent Printers will message you on WhatsApp/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: BTN })).toBeInTheDocument();
  });

  it.each([
    ["opted in", { ...base, whatsappOptIn: true }],
    ["opted out", { ...base, whatsappOptedOutAt: "2026-02-01T00:00:00Z" }],
    ["no phone", { ...base, phone: undefined }],
    ["guest", null],
  ])("is hidden for %s", (_n, u) => {
    setAuth(u);
    render(<WhatsAppOptInCard />);
    expect(screen.queryByRole("button", { name: BTN })).not.toBeInTheDocument();
  });

  it("is hidden until the auth store hydrates", () => {
    setAuth(base, false);
    render(<WhatsAppOptInCard />);
    expect(screen.queryByRole("button", { name: BTN })).not.toBeInTheDocument();
  });

  it("opts in with the order_confirmation source and shows the masked phone", async () => {
    api.updateProfile.mockResolvedValue({ ...base, phone: undefined, whatsappOptIn: true });
    const u = userEvent.setup();
    render(<WhatsAppOptInCard />);
    await u.click(screen.getByRole("button", { name: BTN }));
    expect(api.updateProfile).toHaveBeenCalledWith("t", { whatsappOptIn: true, whatsappOptInSource: "order_confirmation" });
    expect(await screen.findByRole("status")).toHaveTextContent(/WhatsApp updates are on for.*3210/);
    expect(useAuthStore.getState().user).toMatchObject({ whatsappOptIn: true, phone: "+91 9876543210" });
    expect(useAuthStore.getState().token).toBe("t");
  });

  it("shows an inline error and keeps the button usable on failure", async () => {
    api.updateProfile.mockRejectedValue(new ApiError("x", 429));
    const u = userEvent.setup();
    render(<WhatsAppOptInCard />);
    await u.click(screen.getByRole("button", { name: BTN }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Too many changes/);
    await waitFor(() => expect(screen.getByRole("button", { name: BTN })).toBeEnabled());
  });

  it("explains a missing verified phone on 422", async () => {
    api.updateProfile.mockRejectedValue(new ApiError("x", 422, "whatsapp_phone_required"));
    const u = userEvent.setup();
    render(<WhatsAppOptInCard />);
    await u.click(screen.getByRole("button", { name: BTN }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/verify a phone number/i);
  });
});
