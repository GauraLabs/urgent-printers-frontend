"use client";

import { Heart } from "lucide-react";
import { useWishlistStore } from "@/features/wishlist/store";
import { useMounted } from "@/hooks/useMounted";
import { cn } from "@/lib/utils";

interface WishlistButtonProps {
  productId: string;
  productSlug: string;
  productName: string;
  productImage: string;
}

export function WishlistButton({ productId, productSlug, productName, productImage }: WishlistButtonProps) {
  const mounted = useMounted();
  const toggleItem = useWishlistStore((s) => s.toggleItem);
  const wishlisted = useWishlistStore((s) => s.isWishlisted(productId));
  const isWishlisted = mounted && wishlisted;

  function handleClick(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    toggleItem({ productId, productSlug, productName, productImage });
  }

  return (
    <button
      onClick={handleClick}
      aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
      aria-pressed={isWishlisted}
      // 44px tap target around a smaller circle; offsets put the circle 10px from the corner, level with the card badge.
      className={cn(
        "group/wish absolute top-1 right-1 md:top-1.5 md:right-1.5 z-10 flex h-11 w-11 items-center justify-center outline-none",
        isWishlisted ? "text-rose-500" : "text-muted-foreground hover:text-rose-400"
      )}
    >
      <span
        className={cn(
          "flex h-8 w-8 md:h-9 md:w-9 items-center justify-center rounded-full",
          "bg-white/80 backdrop-blur-sm shadow-sm border border-white/60",
          "transition-all group-hover/wish:scale-110 group-active/wish:scale-95",
          "group-focus-visible/wish:ring-2 group-focus-visible/wish:ring-ring"
        )}
      >
        <span key={isWishlisted ? "filled" : "empty"} className="inline-flex">
          <Heart size={15} className={cn(isWishlisted && "fill-rose-500")} />
        </span>
      </span>
    </button>
  );
}
