"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { apiFetch, API_URL } from "@/lib/api/client";
import type { BackendAnnouncement } from "@/lib/api/homepage";
import { mapSiteStatusCod, type SiteStatus } from "@/lib/api/siteStatus";

interface Snapshot {
  status: SiteStatus | null;
  announcement: BackendAnnouncement | null;
}

const StorefrontContext = createContext<Snapshot | null>(null);
export const useStorefront = () => useContext(StorefrontContext);

export function StorefrontUpdates({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    if (!API_URL) return;
    let stream: EventSource | undefined;
    let timer: number;
    let timeout: number;
    let pending: AbortController | undefined;
    let previous = "";

    function stop() {
      window.clearTimeout(timer);
      window.clearTimeout(timeout);
      stream?.close();
      stream = undefined;
      pending?.abort();
      pending = undefined;
    }

    function publish(data: Partial<Snapshot>) {
      const status = data.status;
      setSnapshot((current) => ({
        status: status ? { ...status, cod: mapSiteStatusCod(status.cod) } : current?.status ?? null,
        announcement: data.announcement === undefined ? current?.announcement ?? null : data.announcement,
      }));
    }

    // Either endpoint can fail independently. Preserve the last known value
    // for that notice and retry streaming on the next visible poll.
    function fallback() {
      stop();
      previous = "";
      const request = new AbortController();
      pending = request;
      timer = window.setTimeout(connect, 30_000);
      timeout = window.setTimeout(() => request.abort(), 8000);
      const options = { cache: "no-store", signal: request.signal } as const;
      async function refresh<T>(path: string, update: (value: T) => void) {
        try {
          const value = await apiFetch<T>(path, options);
          if (!request.signal.aborted) update(value);
        } catch {
          // Reconnect on the next poll, keeping any existing pause in effect.
        }
      }
      void refresh<SiteStatus>("/site-status", (status) => publish({ status }));
      void refresh<BackendAnnouncement | null>("/content/announcement", (announcement) => publish({ announcement }));
    }

    function connect() {
      stop();
      if (document.hidden) return;
      if (!window.EventSource) return fallback();
      let source: EventSource;
      try {
        source = new EventSource(`${API_URL}/site-status/events`);
      } catch {
        return fallback();
      }
      stream = source;
      timer = window.setTimeout(fallback, 5000);
      source.onmessage = ({ data }) => {
        if (stream !== source) return;
        try {
          if (previous !== data) {
            const update: Snapshot = JSON.parse(data);
            if (typeof update.status?.orders_halted !== "boolean") return fallback();
            publish(update);
            previous = data;
          }
          window.clearTimeout(timer);
          timer = window.setTimeout(fallback, 30_000);
        } catch {
          fallback();
        }
      };
      source.onerror = () => {
        if (stream === source) fallback();
      };
    }

    function restore(event: PageTransitionEvent) {
      if (event.persisted) connect();
    }

    connect();
    document.addEventListener("visibilitychange", connect);
    window.addEventListener("online", connect);
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", restore);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", connect);
      window.removeEventListener("online", connect);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("pageshow", restore);
    };
  }, []);

  return <StorefrontContext.Provider value={snapshot}>{children}</StorefrontContext.Provider>;
}
