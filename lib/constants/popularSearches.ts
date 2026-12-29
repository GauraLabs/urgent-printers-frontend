/** Tops up the backend's popular searches. Each term must match products: search is a whole-query substring match. */
export const FALLBACK_POPULAR_SEARCHES: string[] = [
  "Shagun Envelope",
  "Petal Cone",
  "Gift Tag",
  "Sticker",
  "Welcome Board",
];

const MAX_POPULAR_SEARCHES = 6;

/** Backend terms first, then fallbacks that don't repeat one (same, containing or contained, ignoring case). */
export function withFallbackSearches(terms: string[]): string[] {
  const shown: string[] = [];
  const keys: string[] = [];
  const add = (term: string, isRepeat: (key: string) => boolean): void => {
    const key = term.toLowerCase();
    if (shown.length >= MAX_POPULAR_SEARCHES || keys.some(isRepeat)) return;
    shown.push(term);
    keys.push(key);
  };
  for (const term of terms) add(term, (key) => key === term.toLowerCase());
  for (const term of FALLBACK_POPULAR_SEARCHES) {
    const own = term.toLowerCase();
    add(term, (key) => key.includes(own) || own.includes(key));
  }
  return shown;
}
