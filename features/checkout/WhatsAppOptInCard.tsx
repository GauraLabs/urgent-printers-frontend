"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, MessageCircle } from "lucide-react";
import { useAuthStore } from "@/features/auth/store";
import { updateProfile, whatsappOptInErrorMessage } from "@/lib/api/auth";
import { cn } from "@/lib/utils";

interface WhatsAppOptInCardProps {
  className?: string;
}

export function WhatsAppOptInCard({ className }: WhatsAppOptInCardProps) {
  const isHydrated = useAuthStore((s) => s._isHydrated);
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedPhone, setConfirmedPhone] = useState<string | null>(null);

  if (confirmedPhone) {
    return (
      <div
        role="status"
        className={cn("rounded-2xl border border-border bg-card px-5 py-4 flex items-center gap-3 text-sm", className)}
      >
        <CheckCircle2 size={18} className="text-success shrink-0" />
        <p>
          WhatsApp updates are on for <span className="font-semibold">•••• {confirmedPhone.replace(/\D/g, "").slice(-4)}</span>
        </p>
      </div>
    );
  }

  if (!isHydrated || !user || !user.phone || user.whatsappOptIn || user.whatsappOptedOutAt) return null;

  async function handleClick() {
    const state = useAuthStore.getState();
    const authToken = state.token;
    const phone = state.user?.phone;
    if (!authToken || !phone) return;
    setError(null);
    setSaving(true);
    try {
      const updated = await updateProfile(authToken, { whatsappOptIn: true, whatsappOptInSource: "order_confirmation" });
      const current = useAuthStore.getState();
      setUser({ ...updated, phone: updated.phone ?? phone }, current.token ?? authToken);
      setConfirmedPhone(updated.phone ?? phone);
    } catch (err) {
      setError(whatsappOptInErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="whatsapp-optin-heading"
      className={cn("rounded-2xl border border-border bg-secondary/50 px-5 py-4", className)}
    >
      <div className="flex items-start gap-3">
        <MessageCircle size={18} className="text-success shrink-0 mt-0.5" />
        <div className="min-w-0">
          <h2 id="whatsapp-optin-heading" className="font-semibold text-sm">Get order updates on WhatsApp</h2>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            Urgent Printers will message you on WhatsApp when your order is confirmed, printed, shipped and delivered.
            You can turn this off anytime in your profile, or reply STOP.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={handleClick}
        disabled={saving}
        className={cn(
          "mt-3 w-full sm:w-auto flex items-center justify-center gap-2 h-10 px-5 rounded-xl text-sm font-semibold",
          "border border-border bg-card hover:bg-muted transition-colors",
          "disabled:opacity-60 disabled:cursor-not-allowed"
        )}
      >
        {saving && <Loader2 size={15} className="animate-spin" />}
        Turn on WhatsApp updates
      </button>
      {error && <p role="alert" className="text-xs text-destructive mt-2">{error}</p>}
    </section>
  );
}
