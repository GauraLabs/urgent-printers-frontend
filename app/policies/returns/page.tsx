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
      <p>If your order arrives damaged, defective, or different from the artwork you approved, tell us within <strong>{RETURN_WINDOW_DAYS} days of delivery</strong> with photos. We will reprint it or refund you in full. If we need the item back, we will tell you; you don&apos;t need to send anything unless we ask.</p>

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
        <li>We start your refund within {REFUND_START_BUSINESS_DAYS.min}–{REFUND_START_BUSINESS_DAYS.max} business days of approving it. Your bank may then take a further {BANK_REFUND_BUSINESS_DAYS.min}–{BANK_REFUND_BUSINESS_DAYS.max} business days to show it.</li>
      </ul>

      <h2>How to Claim</h2>
      <p>Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> or call <a href={CONTACT_PHONE_HREF}>{CONTACT_PHONE_DISPLAY}</a> with your order number and photos. We aim to resolve quality claims within 2 business days.</p>

      <h2>Contact & Grievances</h2>
      <p>Not happy with our answer? Our Grievance Officer, Arvind Sharma, can help: <a href={CONTACT_PHONE_HREF}>{CONTACT_PHONE_DISPLAY}</a> or <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. See the <Link href="/policies/terms#grievance-officer">Terms of Service</Link> for details.</p>
    </article>
  );
}
