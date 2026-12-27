import { ROUTES } from "@/lib/constants/routes";
import { apiFetch } from "./client";
import { logApiError } from "./logApiError";

// ─── Backend shape ────────────────────────────────────────────────────────────

interface BackendNavLink {
  id: number;
  label: string;
  category_id: number | null;
  category_name: string | null;
  category_slug: string | null;
  custom_url: string | null;
  placement: "header" | "footer";
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface NavLink {
  id?: string;
  label: string;
  href: string;
}

function resolveHref(link: BackendNavLink): string {
  if (link.category_slug) return ROUTES.category(link.category_slug);
  return link.custom_url ?? ROUTES.products;
}

function mapNavLink(link: BackendNavLink): NavLink {
  return { id: String(link.id), label: link.label, href: resolveHref(link) };
}

// ─── API functions ────────────────────────────────────────────────────────────

export const NAV_LINKS_CACHE_TAG = "nav-links";

export async function getNavLinks(placement: "header" | "footer"): Promise<NavLink[]> {
  // REAL API: GET /api/v1/content/nav-links?placement=header|footer — pre-filtered to active links with active categories
  if (!process.env.NEXT_PUBLIC_API_URL) {
    return [];
  }
  try {
    const data = await apiFetch<BackendNavLink[]>(`/content/nav-links?placement=${placement}`, {
      next: { revalidate: 3600, tags: [NAV_LINKS_CACHE_TAG] },
    });
    return data.map(mapNavLink);
  } catch (err) {
    logApiError(`getNavLinks(${placement})`, err);
    return [];
  }
}
