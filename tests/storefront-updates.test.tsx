import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StorefrontUpdates } from "@/features/site-status/StorefrontUpdates";
import { SiteStatusBanner } from "@/components/layout/SiteStatusBanner";
import { AnnouncementBar } from "@/components/layout/AnnouncementBar";
import { apiFetch } from "@/lib/api/client";
import { SafeImage } from "@/components/common/SafeImage";

vi.mock("@/lib/api/client", () => ({ API_URL: "https://api.test/api/v1", apiFetch: vi.fn() }));

class Feed {
  static latest: Feed;
  onmessage?: (event: { data: string }) => void;
  onerror?: () => void;
  close = vi.fn();
  constructor(readonly url: string) {
    Feed.latest = this;
  }
  send(paused: boolean, message: string | null) {
    const status = { orders_halted: paused, message: "Maintenance" };
    const announcement = message ? { message, countdown_end_at: null } : null;
    this.onmessage?.({ data: JSON.stringify({ status, announcement }) });
  }
}

function mount() {
  vi.stubGlobal("EventSource", Feed);
  return render(<StorefrontUpdates><SiteStatusBanner /><AnnouncementBar /></StorefrontUpdates>);
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("live storefront notices", () => {
  it("pauses, edits, resumes and removes notices in an open tab", () => {
    const view = mount();
    const feed = Feed.latest;
    expect(feed.url).toBe("https://api.test/api/v1/site-status/events");
    act(() => feed.send(true, "Holiday hours"));
    expect(screen.getByText("Maintenance")).toBeVisible();
    expect(screen.getByText("Holiday hours")).toBeVisible();
    act(() => feed.send(false, "New hours"));
    expect(screen.queryByText("Maintenance")).toBeNull();
    expect(screen.getByText("New hours")).toBeVisible();
    act(() => feed.send(false, null));
    expect(screen.queryByText("New hours")).toBeNull();
    view.unmount();
    expect(feed.close).toHaveBeenCalledOnce();
  });

  it("keeps a pause through outages, polls, and reconnects after 30 seconds", async () => {
    vi.useFakeTimers();
    mount();
    const feed = Feed.latest;
    act(() => feed.send(true, null));
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(null);
    await act(async () => feed.onerror?.());
    expect(screen.getByText("Maintenance")).toBeVisible();
    expect(feed.close).toHaveBeenCalledOnce();
    expect(apiFetch).toHaveBeenCalledWith("/site-status", expect.objectContaining({ cache: "no-store" }));
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(Feed.latest).not.toBe(feed);
    act(() => Feed.latest.send(false, null));
    expect(screen.queryByText("Maintenance")).toBeNull();
  });

  it("gets the pause even when the announcement service fails and streaming is unavailable", async () => {
    vi.stubGlobal("EventSource", undefined);
    vi.mocked(apiFetch).mockResolvedValueOnce({ orders_halted: true, message: "Closed" }).mockRejectedValueOnce(new Error());
    render(<StorefrontUpdates><SiteStatusBanner /></StorefrontUpdates>);
    expect(await screen.findByText("Closed")).toBeVisible();
  });

  it("closes hidden connections and refreshes when the tab becomes visible", () => {
    mount();
    const first = Feed.latest;
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    try {
      act(() => { document.dispatchEvent(new Event("visibilitychange")); });
      expect(first.close).toHaveBeenCalledOnce();
      hidden.mockReturnValue(false);
      act(() => { document.dispatchEvent(new Event("visibilitychange")); });
      expect(Feed.latest).not.toBe(first);
    } finally {
      hidden.mockRestore();
    }
  });

  it("recovers a stalled stream and ignores late updates from the closed connection", async () => {
    vi.useFakeTimers();
    mount();
    const feed = Feed.latest;
    vi.mocked(apiFetch).mockResolvedValueOnce({ orders_halted: true, message: "Paused" }).mockResolvedValueOnce(null);
    await act(() => vi.advanceTimersByTimeAsync(5000));
    act(() => feed.send(false, null));
    expect(screen.getByText("Paused")).toBeVisible();
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(Feed.latest).not.toBe(feed);
  });
});

it("bypasses image transformations only for small pre-sized CDN icons", () => {
  const src = "https://cdn.urgentprinters.com/category/example_thumb.webp";
  const { rerender } = render(<SafeImage src={src} alt="Card" fill sizes="48px" />);
  expect(screen.getByAltText("Card")).toHaveAttribute("src", src);
  rerender(<SafeImage src={src} alt="Card" fill sizes="100vw" />);
  expect(screen.getByAltText("Card").getAttribute("src")).toContain("/_next/image");
});
