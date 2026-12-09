import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_HANDLING_DAYS, POLICIES_LAST_UPDATED, SHIPPING_COST, SHIPPING_THRESHOLD, STANDARD_TRANSIT_DAYS } from "@/lib/constants/shipping";
import { formatPrice } from "@/lib/utils";
import { PolicyContactLine } from "../PolicyContact";

export const metadata: Metadata = {
  title: "Shipping Info",
  description:
    "Delivery charges, production time and tracking for Urgent Printers orders across India: ₹99 delivery, free on items totalling ₹999 or more.",
  alternates: { canonical: "/policies/shipping" },
};

export default function ShippingPage() {
  return (
    <article>
      <h1>Shipping Information</h1>
      <p className="text-sm text-muted-foreground">Last updated: {POLICIES_LAST_UPDATED}</p>
      <p>We deliver across India through our shipping partner.</p>

      <h2>Delivery Charge</h2>
      <p>There is one delivery option: <strong>{formatPrice(SHIPPING_COST)}</strong>, and <strong>free</strong> when your items total {formatPrice(SHIPPING_THRESHOLD)} or more (judged before any coupon). All prices include GST.</p>

      <h2>How Long It Takes</h2>
      <ul>
        <li><strong>Production</strong> starts after you approve your artwork. Turnaround options differ by product, and any extra cost is part of the product&apos;s price. By default it is {DEFAULT_HANDLING_DAYS.min}–{DEFAULT_HANDLING_DAYS.max} business days before dispatch.</li>
        <li><strong>Delivery</strong> usually takes {STANDARD_TRANSIT_DAYS.min}–{STANDARD_TRANSIT_DAYS.max} business days after dispatch.</li>
        <li>You see an estimated delivery date at checkout.</li>
      </ul>

      <h2>Tracking</h2>
      <p>When your order is dispatched we send the tracking details by email, and by WhatsApp if you chose to receive WhatsApp updates. You can also follow it in your <Link href="/account/orders">order history</Link>.</p>

      <h2>Undeliverable Orders</h2>
      <p>If delivery fails after two attempts, the parcel is returned to us. Re-delivery costs ₹149. Contact us within 7 days to arrange it.</p>

      <h2>Bulk Orders</h2>
      <p>For orders above 50kg or needing pallet delivery, contact us for a custom quote.</p>
      <PolicyContactLine />
    </article>
  );
}
