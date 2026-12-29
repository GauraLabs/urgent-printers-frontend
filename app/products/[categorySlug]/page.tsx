import type { Metadata } from "next";
import { categoryListingMetadata, renderCategoryListing } from "@/features/categories/CategoryListingPage";

interface PageProps {
  params: Promise<{ categorySlug: string }>;
}

// Never read searchParams here: listing params are rewritten to app/category-listing (next.config.ts).
// force-static makes useSearchParams() empty while prerendering instead of leaving the listing to the client.
export const dynamic = "force-static";
export const revalidate = 60;

// Empty so pages render on first visit and a build never depends on the API.
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { categorySlug } = await params;
  return categoryListingMetadata(categorySlug, {});
}

export default async function CategoryPage({ params }: PageProps) {
  const { categorySlug } = await params;
  return renderCategoryListing(categorySlug, {});
}
