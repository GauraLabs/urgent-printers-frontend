"use client";

import { useEffect, useState } from "react";
import { XIcon } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ROUTES } from "@/lib/constants/routes";
import { SignInMethods } from "./SignInMethods";

interface SignInPanelProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  /** Where focus goes when the panel closes. */
  finalFocus: () => HTMLElement | null;
}

// A Google prompt left open would otherwise outlive the panel that asked for it.
function CancelGooglePromptOnClose(): null {
  useEffect(() => () => window.google?.accounts.id.cancel?.(), []);
  return null;
}

/** Sign in without leaving the page: a bottom sheet on mobile, a centred dialog on desktop. */
export function SignInPanel({ open, onClose, title, description, finalFocus }: SignInPanelProps) {
  const [inProgress, setInProgress] = useState(false);

  function close(): void {
    setInProgress(false);
    onClose();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => { if (!next) close(); }}
      // A stray tap outside must not throw away a half-entered OTP; Close and Escape still work.
      disablePointerDismissal={inProgress}
    >
      <DialogContent
        showCloseButton={false}
        finalFocus={() => finalFocus() ?? true}
        className={
          "top-auto bottom-0 left-0 flex max-h-[90dvh] max-w-full translate-x-0 translate-y-0 flex-col overflow-y-auto overscroll-contain rounded-b-none rounded-t-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:max-w-full " +
          "md:top-1/2 md:bottom-auto md:left-1/2 md:max-w-md md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:p-6"
        }
      >
        <CancelGooglePromptOnClose />
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <DialogTitle className="text-xl font-bold">{title}</DialogTitle>
            <DialogDescription className="break-words">{description}</DialogDescription>
          </div>
          <DialogClose
            aria-label="Close"
            className="-mt-2 -mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <XIcon size={18} aria-hidden="true" />
          </DialogClose>
        </div>

        {/* 44px touch targets without changing how the login page looks */}
        <div className="[&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_button]:min-h-11 [&_input]:min-h-11 [&_button[aria-label$=password]]:top-[26px] [&_button[aria-label$=password]]:right-0 [&_button[aria-label$=password]]:flex [&_button[aria-label$=password]]:min-w-11 [&_button[aria-label$=password]]:items-center [&_button[aria-label$=password]]:justify-center">
          <SignInMethods
            onDone={close}
            onProgressChange={setInProgress}
            focusSteps
            forgotPasswordHref={`${ROUTES.forgotPassword}?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`}
            forgotPasswordNote="Forgot password opens another page, so you'll need to choose your file again."
          />
        </div>

        <p className="text-center text-xs text-muted-foreground">
          By continuing you agree to our{" "}
          <a href={ROUTES.policyTerms} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">Terms of Service</a>
          {" "}and{" "}
          <a href={ROUTES.policyPrivacy} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">Privacy Policy</a>.
        </p>
      </DialogContent>
    </Dialog>
  );
}
