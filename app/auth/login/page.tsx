"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { SignInMethods } from "@/features/auth/SignInMethods";
import { safeRedirect } from "@/lib/safeRedirect";

// ─── Main login page ──────────────────────────────────────────────────────────

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  function handleDone() {
    router.replace(safeRedirect(searchParams.get("redirect")));
  }

  return (
    <>
      <div className="mb-6">
        <h1 className="font-heading font-bold text-2xl">Sign in</h1>
        <p className="text-muted-foreground text-sm mt-1">
          New or returning — we&apos;ll sort it out
        </p>
      </div>

      <SignInMethods onDone={handleDone} />
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="flex justify-center py-8">
        <Loader2 size={24} className="animate-spin text-primary" />
      </div>
    }>
      <LoginContent />
    </Suspense>
  );
}
