"use client";

import { SlidersHorizontal } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { buttonVariants } from "@/components/ui/button";
import { FilterControls } from "./FilterControls";
import { useProductFilters } from "./useProductFilters";
import { useFiltersDrawerState } from "./listingHandoff";
import { useAppPathname } from "@/hooks/useAppPathname";
import { cn } from "@/lib/utils";
import type { Category } from "@/types";

interface FiltersDrawerProps {
  categories: Category[];
  showCategoryFilter?: boolean;
  disabled?: boolean;
}

export function FiltersDrawer({ categories, showCategoryFilter, disabled }: FiltersDrawerProps) {
  const { open, setOpen, bodyRef, onBodyScroll } = useFiltersDrawerState(useAppPathname());
  const { activeCount, clearAll } = useProductFilters();

  if (disabled) {
    return (
      <span
        title="Filters aren't available for search results"
        className={cn(
          buttonVariants({ variant: "outline", size: "sm" }),
          "gap-2 lg:hidden opacity-50 pointer-events-none"
        )}
      >
        <SlidersHorizontal size={14} />
        Filters
      </span>
    );
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        className={cn(
          buttonVariants({ variant: "outline", size: "sm" }),
          "gap-2 lg:hidden relative"
        )}
      >
        <SlidersHorizontal size={14} />
        Filters
        {activeCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-orange text-brand-orange-foreground text-[9px] font-bold flex items-center justify-center">
            {activeCount}
          </span>
        )}
      </SheetTrigger>

      <SheetContent side="bottom" className="max-h-[85dvh] flex flex-col gap-0 rounded-t-2xl">
        <SheetHeader className="shrink-0 pb-4 border-b border-border">
          <SheetTitle className="font-heading text-base">Filter Products</SheetTitle>
        </SheetHeader>
        <div ref={bodyRef} onScroll={onBodyScroll} className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-4 px-4">
          <FilterControls
            categories={categories}
            showCategoryFilter={showCategoryFilter}
            onClose={() => setOpen(false)}
          />
        </div>
        <div className="shrink-0 flex items-center gap-3 border-t border-border bg-popover px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {activeCount > 0 && (
            <button
              type="button"
              onClick={() => { clearAll(); setOpen(false); }}
              className={cn(buttonVariants({ variant: "outline" }), "flex-1")}
            >
              Clear all ({activeCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className={cn(buttonVariants(), "flex-1 bg-brand-orange text-brand-orange-foreground hover:bg-brand-orange/90 font-semibold")}
          >
            Show results
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
