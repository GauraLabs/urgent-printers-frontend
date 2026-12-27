import { timingSafeEqual, createHash } from "crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { CATEGORIES_CACHE_TAG } from "@/lib/api/categories";
import { NAV_LINKS_CACHE_TAG } from "@/lib/api/navLinks";
import { PRODUCTS_CACHE_TAG } from "@/lib/api/products";
import { NextResponse, type NextRequest } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { planProductRevalidation, SEO_CATALOG_PATHS } from "@/lib/revalidate-products";

const RATE_LIMIT = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

// Hashing both sides to a fixed-length digest first avoids timingSafeEqual's
// length-mismatch throw without leaking the secret's length (same as site-status).
function safeCompare(a: string, b: string): boolean {
  const hashA = createHash("sha256").update(a).digest();
  const hashB = createHash("sha256").update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const clientIp = getClientIp(request.headers);
  const { allowed } = checkRateLimit(`revalidate-products:${clientIp}`, RATE_LIMIT, RATE_LIMIT_WINDOW_MS);

  if (!allowed) {
    return NextResponse.json({ message: "Too many requests" }, { status: 429 });
  }

  const secret = request.headers.get("X-Revalidate-Secret");
  const expected = process.env.REVALIDATE_SECRET;

  if (!expected || !secret || !safeCompare(secret, expected)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON" }, { status: 400 });
  }

  const plan = planProductRevalidation(body);
  if (!plan.ok) {
    return NextResponse.json({ message: plan.error }, { status: 400 });
  }

  if (!plan.all && plan.navigationOnly) {
    revalidateTag(NAV_LINKS_CACHE_TAG, { expire: 0 });
    return NextResponse.json({ revalidated: true, paths: 0 });
  }

  // Stock reservations affect listings but the header counts active products
  // regardless of inventory. Expiring its tags also invalidates unrelated pages.
  if (plan.all || !plan.stockOnly) {
    revalidateTag(NAV_LINKS_CACHE_TAG, { expire: 0 });
    revalidateTag(CATEGORIES_CACHE_TAG, { expire: 0 });
  }
  revalidateTag(PRODUCTS_CACHE_TAG, { expire: 0 });
  for (const path of SEO_CATALOG_PATHS) revalidatePath(path);

  if (plan.all) {
    revalidatePath("/", "layout");
    return NextResponse.json({ revalidated: true, all: true });
  }

  for (const path of plan.paths) revalidatePath(path);
  return NextResponse.json({ revalidated: true, paths: plan.paths.length });
}
