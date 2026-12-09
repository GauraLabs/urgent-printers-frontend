import type { Metadata } from "next";
import Link from "next/link";
import { BANK_REFUND_BUSINESS_DAYS, PAYMENT_WINDOW_MINUTES, POLICIES_LAST_UPDATED, REFUND_START_BUSINESS_DAYS, RETURN_WINDOW_DAYS } from "@/lib/constants/shipping";
import { CONTACT_PHONE_DISPLAY, CONTACT_PHONE_HREF, SUPPORT_EMAIL } from "@/lib/seo/site";

export const metadata: Metadata = {
  title: "Returns Policy",
  description:
    "Returns, cancellations and refunds at Urgent Printers: no change-of-mind returns on personalised prints, reprint or full refund for damaged or wrong items reported within 7 days, and how refunds are paid.",
  alternates: { canonical: "/policies/returns" },
};

export default function ReturnsPage() {
  return (
    <article>
      <h1>Returns & Refund Policy</h1>
      <p className="text-sm text-muted-foreground">Last updated: {POLICIES_LAST_UPDATED}</p>
      <p>Every print is made to your specification, so we cannot accept returns because you changed your mind. We do stand behind our quality: if something is wrong with what we made, we put it right.</p>

      <h2>Damaged, Defective or Not As Approved</h2>
      <p>If your order arrives damaged, defective, or different from the artwork you approved, tell us within <strong>{RETURN_WINDOW_DAYS} days of delivery</strong>. Email or call us with your order number and photos. We usually decide from the photos within 2 business days. We will then reprint it or refund you in full.</p>
      <ul>
        <li><strong>Usually nothing needs to be sent back.</strong> Your refund or reprint does not wait for a return.</li>
        <li><strong>If we do need the item back,</strong> we arrange a free pickup from your address through our courier partner, at our cost. There is no return label or packaging charge for you. Hand the parcel over when the courier comes.</li>
        <li>Please keep the item until we confirm whether we need it.</li>
        <li><strong>Refund:</strong> started within {REFUND_START_BUSINESS_DAYS.min}–{REFUND_START_BUSINESS_DAYS.max} business days of approval (see How Refunds Are Paid).</li>
        <li><strong>Reprint:</strong> dispatched within the product&apos;s usual production time, with no extra delivery charge.</li>
        <li><strong>Change of mind:</strong> not accepted, because every print is made to your order.</li>
      </ul>

      <h2>Artwork Errors</h2>
      <p>We are not responsible for mistakes in artwork you approved (spelling, wrong colours in your files, and so on). Please check your proof carefully before approving it.</p>

      <h2>Cancelling an Order</h2>
      <p>You can cancel online from your order page while the order status is <strong>Order Placed</strong> or <strong>Confirmed</strong>. You get a full refund of anything you have paid. After that, contact us and these terms apply:</p>
      <ul>
        <li><strong>Before artwork approval</strong> — full refund.</li>
        <li><strong>After artwork approval but before printing</strong> — 50% refund.</li>
        <li><strong>After printing begins</strong> — no refund (materials and labour are already committed).</li>
      </ul>

      <h2>Payments That Don&apos;t Complete</h2>
      <ul>
        <li>An online order that isn&apos;t paid is held for {PAYMENT_WINDOW_MINUTES} minutes and then cancelled automatically. Nothing is charged.</li>
        <li>If a payment reaches us for an order that was already cancelled or expired, or a second payment for the same order, it is refunded in full to the original payment method.</li>
      </ul>

      <h2>How Refunds Are Paid</h2>
      <ul>
        <li>Online payments are refunded to the original payment method (card, UPI, net banking or wallet).</li>
        <li>Cash on Delivery orders are refunded by bank transfer or UPI. We will ask you for the details.</li>
        <li>This applies to quality refunds and cancellations alike: we start the refund within {REFUND_START_BUSINESS_DAYS.min}–{REFUND_START_BUSINESS_DAYS.max} business days of approving it. Your bank may then take a further {BANK_REFUND_BUSINESS_DAYS.min}–{BANK_REFUND_BUSINESS_DAYS.max} business days to show it.</li>
      </ul>

      <h2>How to Claim</h2>
      <p>Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> or call <a href={CONTACT_PHONE_HREF}>{CONTACT_PHONE_DISPLAY}</a> with your order number and photos. We aim to resolve quality claims within 2 business days.</p>

      <h2>Contact & Grievances</h2>
      <p>Not happy with our answer? Our Grievance Officer, Arvind Sharma, can help: <a href={CONTACT_PHONE_HREF}>{CONTACT_PHONE_DISPLAY}</a> or <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. See the <Link href="/policies/terms#grievance-officer">Terms of Service</Link> for details.</p>
    </article>
  );
}
