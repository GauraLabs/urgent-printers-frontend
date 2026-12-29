import { apiFetch } from "./client";
import { logApiError } from "./logApiError";

// Popular terms are raw visitor input, bots included. Only show ones that read like a search.
const MAX_TERM_LENGTH = 40;
const PLAIN_TERM = /^[\p{L}\p{M}\p{N}\u200C\u200D &'\u2019\-.,/+]+$/u;

function isPlainTerm(term: string): boolean {
  return term.length <= MAX_TERM_LENGTH && term.trim() !== "" && PLAIN_TERM.test(term);
}

// ─── API functions ────────────────────────────────────────────────────────────

export async function getPopularSearches(): Promise<string[]> {
  // REAL API: GET /api/v1/search/popular — Redis-cached, precomputed by a beat task
  if (!process.env.NEXT_PUBLIC_API_URL) {
    return [];
  }
  try {
    const terms = await apiFetch<string[]>("/search/popular", {
      next: { revalidate: 3600, tags: ["popular-searches"] },
    });
    return terms.filter(isPlainTerm);
  } catch (err) {
    logApiError("getPopularSearches", err);
    return [];
  }
}
