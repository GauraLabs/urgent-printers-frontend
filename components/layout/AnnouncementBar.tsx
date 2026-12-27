"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useStorefront } from "@/features/site-status/StorefrontUpdates";
import { AnnouncementCountdown } from "./AnnouncementCountdown";

const PLACEHOLDER = "{{timer}}";

function isInFuture(iso: string): boolean {
  return new Date(iso).getTime() > Date.now();
}

function renderMessage(message: string, targetIso: string): ReactNode[] {
  const segments = message.split(PLACEHOLDER);
  const nodes: ReactNode[] = [];

  segments.forEach((segment, index) => {
    if (segment) nodes.push(<span key={`text-${index}`}>{segment}</span>);
    if (index < segments.length - 1) {
      nodes.push(<AnnouncementCountdown key={`timer-${index}`} targetIso={targetIso} />);
    }
  });

  return nodes;
}

export function AnnouncementBar() {
  const announcement = useStorefront()?.announcement;
  const [expiredTarget, setExpiredTarget] = useState<string | null>(null);
  const target = announcement?.message.includes(PLACEHOLDER) ? announcement.countdown_end_at : null;
  useEffect(() => {
    if (!target) return;
    const expiry = target;
    const deadline = Date.parse(expiry);
    // Long countdowns exceed the browser's signed 32-bit timer limit.
    let timer: number;
    function checkExpiry() {
      const remaining = deadline - Date.now();
      if (remaining > 0) timer = window.setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
      else setExpiredTarget(expiry);
    }
    if (Number.isFinite(deadline)) checkExpiry();
    return () => window.clearTimeout(timer);
  }, [target]);
  if (!announcement) return null;

  const countdownTarget = announcement.countdown_end_at;
  const hasPlaceholder = announcement.message.includes(PLACEHOLDER);
  const active = countdownTarget !== null && expiredTarget !== countdownTarget && isInFuture(countdownTarget);
  const expired = hasPlaceholder && countdownTarget !== null && !active;
  if (expired) return null;

  const content =
    hasPlaceholder && active && countdownTarget !== null
      ? renderMessage(announcement.message, countdownTarget)
      : hasPlaceholder
        ? announcement.message.replace(PLACEHOLDER, "").replace(/\s{2,}/g, " ").trim()
        : announcement.message;

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 text-center text-xs sm:text-sm font-medium py-2 px-4"
      style={{ backgroundColor: announcement.bg_color, color: announcement.text_color }}
    >
      <p className="min-w-0 break-words">
        {content}
        {announcement.link_url && announcement.link_text && (
          <>
            {" "}
            <Link href={announcement.link_url} className="underline underline-offset-2 font-semibold">
              {announcement.link_text}
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
