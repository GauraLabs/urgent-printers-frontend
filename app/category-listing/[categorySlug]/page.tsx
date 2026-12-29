import type { Metadata } from "next";
import {
  categoryListingMetadata,
  renderCategoryListing,
  type CategorySearchParams,
} from "@/features/categories/CategoryListingPage";

// Internal: reached only through the /products/<category>?<listing param> rewrite; direct requests redirect.
interface PageProps {
  params: Promise<{ categorySlug: string }>;
  searchParams: Promise<CategorySearchParams>;
}

export const revalidate = 60;

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ categorySlug }, sp] = await Promise.all([params, searchParams]);
  return categoryListingMetadata(categorySlug, sp);
}

export default async function FilteredCategoryPage({ params, searchParams }: PageProps) {
  const [{ categorySlug }, sp] = await Promise.all([params, searchParams]);
  return renderCategoryListing(categorySlug, sp);
}
