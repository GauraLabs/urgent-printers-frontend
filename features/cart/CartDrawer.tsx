"use client";

import Link from "next/link";
import { ShoppingBag, ArrowRight } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useCartStore } from "./store";
import { CartDrawerItem } from "./CartDrawerItem";
import { cartTotalSavings } from "./savings";
import { hasStockIssues, STOCK_BLOCK_REASON, useCartStockStates } from "./stock";
import { formatPrice, cn } from "@/lib/utils";
import { ROUTES } from "@/lib/constants/routes";
import { amountToFreeShipping, capDiscountToMinPayable } from "@/lib/constants/shipping";

export function CartDrawer() {
  const isOpen = useCartStore((s) => s.isOpen);
  const closeCart = useCartStore((s) => s.closeCart);
  const items = useCartStore((s) => s.items);
  const subtotal = useCartStore((s) => s.subtotal());
  const hasPending = useCartStore((s) => s.items.some((i) => i.pricePending && !s.unavailableIds.includes(i.cartItemId) && !s.rateErrorIds.includes(i.cartItemId)));
  const stockStates = useCartStockStates();
  const stockBlocked = hasStockIssues(stockStates);
  const itemCount = useCartStore((s) => s.itemCount());
  const couponDiscount = capDiscountToMinPayable(subtotal, useCartStore((s) => s.appliedCoupon?.discountAmount ?? 0));
  const savings = cartTotalSavings(items, couponDiscount);

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && closeCart()}>
      <SheetContent side="right" className="flex flex-col gap-0 w-full sm:max-w-md p-0 data-[side=right]:h-dvh data-[side=right]:max-h-dvh">
        <SheetHeader className="shrink-0 px-6 py-4 border-b border-border">
          <SheetTitle className="font-heading flex items-center gap-2">
            <ShoppingBag size={18} className="text-brand-orange" />
            Your Cart
            {itemCount > 0 && (
              <span className="text-muted-foreground font-normal text-sm">
                ({itemCount} item{itemCount !== 1 ? "s" : ""})
              </span>
            )}
          </SheetTitle>
        </SheetHeader>

        {items.length === 0 ? (
          /* Empty state */
          <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center">
            <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
              <ShoppingBag size={28} className="text-muted-foreground" />
            </div>
            <div>
              <p className="font-heading font-semibold">Your cart is empty</p>
              <p className="text-sm text-muted-foreground mt-1">
                Add some products to get started.
              </p>
            </div>
            <Link
              href={ROUTES.products}
              onClick={closeCart}
              className={buttonVariants({ variant: "outline" })}
            >
              Browse Products
            </Link>
          </div>
        ) : (
          <>
            {/* Item list */}
            {/* min-h-0: a flex child never shrinks below its content otherwise, which pushed the footer off-screen */}
            <ScrollArea className="flex-1 min-h-0 px-6">
              <div className="divide-y divide-border">
                {items.map((item) => (
                  <CartDrawerItem key={item.cartItemId} item={item} stock={stockStates[item.cartItemId]} />
                ))}
              </div>
            </ScrollArea>

            {/* Footer */}
            <div className="shrink-0 px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-border bg-popover space-y-4">
              {/* Free delivery nudge */}
              {amountToFreeShipping(subtotal) > 0 ? (
                <p className="text-xs text-center text-muted-foreground">
                  Add{" "}
                  <span className="font-semibold text-foreground">
                    {formatPrice(amountToFreeShipping(subtotal))}
                  </span>{" "}
                  more for free delivery
                </p>
              ) : (
                <p className="text-xs text-center text-success font-medium">
                  You qualify for free delivery!
                </p>
              )}

              <Separator />

              <div className="flex items-center justify-between font-semibold">
                <span>Subtotal</span>
                <span>{hasPending ? "Updating…" : formatPrice(subtotal)}</span>
              </div>

              {savings > 0 && (
                <p className="text-xs font-semibold text-foreground -mt-2">
                  You save {formatPrice(savings)}
                </p>
              )}

              {stockBlocked && (
                <p role="status" className="text-xs font-medium text-destructive -mt-2">
                  {STOCK_BLOCK_REASON}
                </p>
              )}

              <p className="text-xs text-muted-foreground -mt-2">
                Apply coupons in your cart. Prices include GST.
              </p>

              <Link
                href={ROUTES.cart}
                onClick={closeCart}
                className={cn(
                  buttonVariants(),
                  "w-full bg-brand-orange hover:bg-brand-orange/90 text-brand-orange-foreground font-semibold justify-center"
                )}
              >
                View Full Cart
                <ArrowRight size={16} className="ml-2" />
              </Link>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
