import type { Metadata } from "next";
import { PAYMENT_WINDOW_MINUTES, POLICIES_LAST_UPDATED } from "@/lib/constants/shipping";
import { GRIEVANCE_OFFICER } from "@/lib/seo/site";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "The terms for ordering from Urgent Printers: prices in INR including GST, payments, artwork responsibility, quality, liability, governing law in India and our Grievance Officer.",
  alternates: { canonical: "/policies/terms" },
};

export default function TermsPage() {
  return (
    <article>
      <h1>Terms of Service</h1>
      <p className="text-sm text-muted-foreground">Last updated: {POLICIES_LAST_UPDATED}</p>
      <p>By using urgentprinters.com you agree to these terms. They are governed by the laws of India.</p>

      <h2>Orders & Payment</h2>
      <ul>
        <li>All prices are in Indian Rupees (₹) and include GST. Delivery is charged separately where it applies (see Shipping Info).</li>
        <li>You can pay online through Razorpay, or by Cash on Delivery where it is offered at checkout.</li>
        <li>An online order is confirmed once your payment succeeds. A Cash on Delivery order is confirmed when you place it.</li>
        <li>An online order that isn&apos;t paid is held for {PAYMENT_WINDOW_MINUTES} minutes and then cancelled automatically.</li>
        <li>Cancellations, refunds and payments that arrive for a cancelled order are covered in our Returns & Refund Policy.</li>
        <li>We may cancel orders that break our policies.</li>
      </ul>

      <h2>Artwork & Intellectual Property</h2>
      <ul>
        <li>You confirm that you own, or have the right to use, all artwork you submit for printing.</li>
        <li>We will not print content that is illegal, defamatory, or infringes someone else&apos;s rights.</li>
        <li>Submitting artwork gives us a limited licence to reproduce it only to fulfil your order.</li>
      </ul>

      <h2>Quality & Colour</h2>
      <p>Print colours can differ slightly from your screen because of monitor calibration and the printing process. We guarantee print quality matching the submitted artwork within industry tolerances (±10% colour variance).</p>

      <h2>Limitation of Liability</h2>
      <p>Our liability is limited to the value of the order in question. We are not liable for indirect or consequential loss.</p>

      <h2>Dispute Resolution</h2>
      <p>Disputes are subject to the courts in Mathura, Uttar Pradesh, India.</p>

      <h2 id="grievance-officer">Grievance Officer</h2>
      <p>Under the Consumer Protection (E-Commerce) Rules, 2020, you can raise a complaint with our Grievance Officer:</p>
      <ul>
        <li><strong>Name:</strong> {GRIEVANCE_OFFICER.name}</li>
        <li><strong>Phone:</strong> <a href={GRIEVANCE_OFFICER.phoneHref}>{GRIEVANCE_OFFICER.phone}</a></li>
        <li><strong>Email:</strong> <a href={`mailto:${GRIEVANCE_OFFICER.email}`}>{GRIEVANCE_OFFICER.email}</a></li>
        <li><strong>Address:</strong> {GRIEVANCE_OFFICER.address}</li>
      </ul>
      <p>We acknowledge complaints within 48 hours and resolve them within one month.</p>
    </article>
  );
}
