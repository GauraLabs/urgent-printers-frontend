import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api/client";

const profile = vi.hoisted(() => ({ updateProfile: vi.fn() }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));

vi.mock("@/lib/api/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/api/auth")>()), updateProfile: profile.updateProfile }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/features/account/PasswordSection", () => ({ PasswordSection: () => null }));
vi.mock("@/features/account/GoogleLinkSection", () => ({ GoogleLinkSection: () => null }));

import ProfilePage from "@/app/account/profile/page";
import { useAuthStore } from "@/features/auth/store";
import type { User } from "@/types";

const user = { id: "1", firstName: "Asha", lastName: "Rao", phone: "+91 9876543210", createdAt: "2026-01-01", whatsappOptIn: false } as User;

describe("profile WhatsApp consent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user, token: "t", isAuthenticated: true, _isHydrated: true });
  });

  it("does not send whatsappOptIn when only the name changed", async () => {
    profile.updateProfile.mockResolvedValue({ ...user, firstName: "Bea" });
    const u = userEvent.setup();
    render(<ProfilePage />);
    const first = screen.getByLabelText(/First name/);
    await u.clear(first);
    await u.type(first, "Bea");
    await u.click(screen.getByRole("button", { name: /Save Changes/ }));
    await waitFor(() => expect(profile.updateProfile).toHaveBeenCalled());
    expect(profile.updateProfile.mock.calls[0][1]).not.toHaveProperty("whatsappOptIn");
  });

  it("reverts the checkbox and explains when a phone is required", async () => {
    profile.updateProfile.mockRejectedValue(new ApiError("x", 422, "whatsapp_phone_required"));
    const u = userEvent.setup();
    render(<ProfilePage />);
    const box = screen.getByRole("checkbox");
    await u.click(box);
    await u.click(screen.getByRole("button", { name: /Save Changes/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/verify a phone number/i);
    expect(box).not.toBeChecked();
    expect(profile.updateProfile.mock.calls[0][1]).toMatchObject({ whatsappOptIn: true });
  });
});
