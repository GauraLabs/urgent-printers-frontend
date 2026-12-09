"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { useProductFilters } from "./useProductFilters";
import { cn } from "@/lib/utils";
import { nestCategories } from "@/lib/seo/category";
import type { Category, ProductBadgeFilter } from "@/types";

// The backend has no tag-facet endpoint, so this is a curated subset of the
// real Product.tags values (lowercase, hyphenated), not a full taxonomy.
// "Bestseller" isn't here: it's a Product.badge value (see Highlights below).
const AVAILABLE_TAGS = [
  { value: "wedding", label: "Wedding" },
  { value: "haldi", label: "Haldi" },
  { value: "birthday", label: "Birthday" },
  { value: "anniversary", label: "Anniversary" },
  { value: "return-gifts", label: "Return Gifts" },
  { value: "sweet-box", label: "Sweet Box" },
  { value: "thank-you", label: "Thank You" },
  { value: "shagun", label: "Shagun" },
];

const BADGE_OPTIONS: { value: ProductBadgeFilter; label: string }[] = [
  { value: "bestseller", label: "Bestseller" },
  { value: "new", label: "New" },
  { value: "sale", label: "On Sale" },
];

const CATEGORY_VISIBLE_LIMIT = 6;
const TAG_VISIBLE_LIMIT = 5;

interface FilterControlsProps {
  categories: Category[];
  showCategoryFilter?: boolean;
  onClose?: () => void;
  disabled?: boolean;
}

export function FilterControls({ categories, showCategoryFilter = true, onClose, disabled }: FilterControlsProps) {
  const { current, setCategory, setPriceRange, toggleTag, setBadge, clearAll, activeCount } = useProductFilters();
  const [localMin, setLocalMin] = useState(current.minPrice);
  const [localMax, setLocalMax] = useState(current.maxPrice);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [showAllTags, setShowAllTags] = useState(false);

  function applyPrice() {
    setPriceRange(localMin, localMax);
  }

  if (disabled) {
    return (
      <div className="rounded-xl border border-dashed border-border p-4">
        <p className="text-sm font-medium mb-1">Filters unavailable</p>
        <p className="text-xs text-muted-foreground">
          Category, price, and tag filters aren&rsquo;t available while searching. Clear your search to use them.
        </p>
      </div>
    );
  }

  const nested = nestCategories(categories);
  const visibleCategories = showAllCategories ? nested : nested.slice(0, CATEGORY_VISIBLE_LIMIT);
  const hasMoreCategories = nested.length > CATEGORY_VISIBLE_LIMIT;

  // A selected tag is never hidden behind "Show all".
  const visibleTags = showAllTags
    ? AVAILABLE_TAGS
    : AVAILABLE_TAGS.filter((t, i) => i < TAG_VISIBLE_LIMIT || current.tags.includes(t.value));
  const hasMoreTags = AVAILABLE_TAGS.length > visibleTags.length || showAllTags;

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <p className="font-heading font-semibold text-sm">Filters</p>
        {activeCount > 0 && (
          <button
            onClick={() => { clearAll(); onClose?.(); }}
            className="text-xs text-primary hover:underline flex items-center gap-1"
          >
            <X size={11} /> Clear all ({activeCount})
          </button>
        )}
      </div>

      {/* Category */}
      {showCategoryFilter && (
        <>
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
              Category
            </p>
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="category"
                  checked={!current.category}
                  onChange={() => setCategory("")}
                  className="accent-primary w-3.5 h-3.5"
                />
                <span className="text-sm">All Products</span>
              </label>
              {visibleCategories.map(({ category: cat, depth }) => (
                <label key={cat.id} className={cn("flex items-center gap-2 cursor-pointer", depth > 0 && "pl-5")}>
                  <input
                    type="radio"
                    name="category"
                    checked={current.category === cat.slug}
                    onChange={() => { setCategory(cat.slug); onClose?.(); }}
                    className="accent-primary w-3.5 h-3.5"
                  />
                  <span className="text-sm">{cat.name}</span>
                </label>
              ))}
              {hasMoreCategories && (
                <button
                  type="button"
                  onClick={() => setShowAllCategories((v) => !v)}
                  className="flex items-center gap-1 text-xs font-medium text-primary hover:underline mt-1 w-fit"
                >
                  {showAllCategories ? (
                    <>Show less <ChevronUp size={12} /></>
                  ) : (
                    <>Show all {nested.length} categories <ChevronDown size={12} /></>
                  )}
                </button>
              )}
            </div>
          </div>
          <Separator />
        </>
      )}

      {/* Price range */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
          Price per Unit (₹)
        </p>
        <div className="flex items-center gap-2">
          <input
            type="number"
            placeholder="Min"
            value={localMin}
            onChange={(e) => setLocalMin(e.target.value)}
            onBlur={applyPrice}
            onKeyDown={(e) => e.key === "Enter" && applyPrice()}
            min={0}
            className={cn(
              "w-full h-8 rounded-md border border-border bg-background px-3 text-sm",
              "focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
            )}
          />
          <span className="text-muted-foreground text-xs shrink-0">to</span>
          <input
            type="number"
            placeholder="Max"
            value={localMax}
            onChange={(e) => setLocalMax(e.target.value)}
            onBlur={applyPrice}
            onKeyDown={(e) => e.key === "Enter" && applyPrice()}
            min={0}
            className={cn(
              "w-full h-8 rounded-md border border-border bg-background px-3 text-sm",
              "focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
            )}
          />
        </div>
      </div>

      <Separator />

      {/* Highlights (Product.badge — distinct from freeform tags) */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
          Highlights
        </p>
        <div className="flex flex-col gap-2">
          {BADGE_OPTIONS.map((opt) => (
            <label key={opt.value} className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={current.badge === opt.value}
                onChange={() => setBadge(opt.value)}
                className="accent-primary w-3.5 h-3.5 rounded"
              />
              <span className="text-sm">{opt.label}</span>
            </label>
          ))}
        </div>
      </div>

      <Separator />

      {/* Tags */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
          Tags
        </p>
        <div className="flex flex-col gap-2">
          {visibleTags.map((tag) => (
            <label key={tag.value} className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={current.tags.includes(tag.value)}
                onChange={() => toggleTag(tag.value)}
                className="accent-primary w-3.5 h-3.5 rounded"
              />
              <span className="text-sm">{tag.label}</span>
            </label>
          ))}
          {hasMoreTags && (
            <button
              type="button"
              onClick={() => setShowAllTags((v) => !v)}
              className="flex items-center gap-1 text-xs font-medium text-primary hover:underline mt-1 w-fit"
            >
              {showAllTags ? (
                <>Show less <ChevronUp size={12} /></>
              ) : (
                <>Show all {AVAILABLE_TAGS.length} tags <ChevronDown size={12} /></>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
