"use client";

import { useCallback, useEffect, useRef } from "react";
import { RecaptchaVerifier } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";

interface Widget {
  verifier: RecaptchaVerifier;
  element: HTMLDivElement;
}

/**
 * Invisible reCAPTCHA for one sign-in flow. grecaptcha refuses to render twice on the same element,
 * so every verifier gets a fresh one. It lives on <body>, outside any dialog that may close around it.
 */
export function useRecaptcha(): { getVerifier: () => RecaptchaVerifier; resetVerifier: () => void } {
  const widgetRef = useRef<Widget | null>(null);

  const resetVerifier = useCallback((): void => {
    const widget = widgetRef.current;
    if (!widget) return;
    widgetRef.current = null;
    try {
      widget.verifier.clear();
    } finally {
      widget.element.remove();
    }
  }, []);

  const getVerifier = useCallback((): RecaptchaVerifier => {
    if (!widgetRef.current) {
      const element = document.createElement("div");
      document.body.appendChild(element);
      try {
        widgetRef.current = { element, verifier: new RecaptchaVerifier(getFirebaseAuth(), element, { size: "invisible" }) };
      } catch (err) {
        element.remove();
        throw err;
      }
    }
    return widgetRef.current.verifier;
  }, []);

  useEffect(() => resetVerifier, [resetVerifier]);

  return { getVerifier, resetVerifier };
}
