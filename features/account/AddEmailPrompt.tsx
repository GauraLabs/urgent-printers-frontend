"use client";

import { useEffect, useRef, useState, type FormEvent, type MutableRefObject } from "react";
import { Loader2, Mail } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { FormField } from "@/components/common/FormField";
import { useAuthStore } from "@/features/auth/store";
import { useMounted } from "@/hooks/useMounted";
import { updateProfile, addEmailErrorMessage, ADD_EMAIL_MESSAGES } from "@/lib/api/auth";
import { cn } from "@/lib/utils";

const emailSchema = z.string().email();

const CHECKOUT_SAVE_TIMEOUT_MS = 3000;
const CHECKOUT_SAVE_FAILED = "We couldn't save your email; you can add it later from your order page.";

export type SavePendingEmail = () => Promise<void>;

interface AddEmailPromptProps {
  className?: string;
  // Lets checkout flush a typed-but-unsaved email before creating the order. Never rejects.
  savePendingRef?: MutableRefObject<SavePendingEmail | null>;
}

export function AddEmailPrompt({ className, savePendingRef }: AddEmailPromptProps) {
  const mounted = useMounted();
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const setUser = useAuthStore((s) => s.setUser);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    if (!savePendingRef) return;
    const ref = savePendingRef;
    ref.current = async () => {
      const email = valueRef.current.trim().toLowerCase();
      const state = useAuthStore.getState();
      if (!state.user || (state.user.email ?? "").trim() !== "") return;
      if (!emailSchema.safeParse(email).success || !state.token) return;
      const authToken = state.token;
      let timedOut = false;
      const save = updateProfile(authToken, { email }).then((updated) => {
        const current = useAuthStore.getState();
        setUser({ ...updated, phone: updated.phone ?? current.user?.phone }, current.token ?? authToken);
        if (!timedOut) toast.success(`Saved. We'll email your order updates to ${updated.email ?? email}.`);
      });
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<void>((resolve) => {
        timer = setTimeout(() => { timedOut = true; resolve(); }, CHECKOUT_SAVE_TIMEOUT_MS);
      });
      try {
        await Promise.race([save, timeout]);
        if (timedOut) {
          save.catch(() => undefined);
          toast(CHECKOUT_SAVE_FAILED);
        }
      } catch {
        toast(CHECKOUT_SAVE_FAILED);
      } finally {
        clearTimeout(timer);
      }
    };
    return () => { if (ref.current) ref.current = null; };
  }, [savePendingRef, setUser]);

  if (!mounted || !user || (user.email ?? "").trim() !== "") return null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = value.trim().toLowerCase();
    if (!emailSchema.safeParse(email).success) {
      setError(ADD_EMAIL_MESSAGES.invalid);
      return;
    }
    const currentToken = useAuthStore.getState().token ?? token;
    if (!currentToken) return;
    setError(null);
    setSaving(true);
    try {
      const updated = await updateProfile(currentToken, { email });
      const current = useAuthStore.getState();
      setUser({ ...updated, phone: updated.phone ?? current.user?.phone }, current.token ?? currentToken);
      toast.success(`Saved. We'll email your order updates to ${updated.email ?? email}.`);
    } catch (err) {
      setError(addEmailErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-label="Add your email"
      className={cn("rounded-2xl border border-brand-orange/40 bg-brand-orange/5 p-4 space-y-3", className)}
    >
      <div className="flex items-start gap-3">
        <Mail size={20} className="text-brand-orange shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-sm">Add your email (optional)</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Get your order confirmation, invoice and updates by email.
          </p>
        </div>
      </div>
      <div className="flex flex-col sm:flex-row sm:items-start gap-3">
        <div className="flex-1">
          <FormField
            id="add-email-input"
            label="Email address"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            value={value}
            onChange={(e) => { setValue(e.target.value); if (error) setError(null); }}
            error={error ?? undefined}
            hint="Please double-check your email. We don't verify it, so a typo means your invoice goes to the wrong inbox."
          />
        </div>
        <button
          type="submit"
          disabled={saving || value.trim() === ""}
          className={cn(
            "flex items-center justify-center gap-2 h-10 px-5 rounded-xl text-sm font-semibold sm:mt-[1.625rem]",
            "bg-brand-orange hover:bg-brand-orange/90 text-brand-orange-foreground",
            "disabled:opacity-50 disabled:cursor-not-allowed transition-all"
          )}
        >
          {saving && <Loader2 size={15} className="animate-spin" />}
          Save email
        </button>
      </div>
    </form>
  );
}
