import type { Metadata } from "next";
import { POLICIES_LAST_UPDATED } from "@/lib/constants/shipping";
import { BUSINESS_ADDRESS, GRIEVANCE_OFFICER, PRIVACY_EMAIL } from "@/lib/seo/site";
export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Urgent Printers collects, uses and protects your personal data under the IT Act 2000 and the DPDP Act 2023, and the choices and rights you have.",
  alternates: { canonical: "/policies/privacy" },
};
export default function PrivacyPage() {
  return (
    <article>
      <h1>Privacy Policy</h1>
      <p className="text-sm text-muted-foreground">Last updated: {POLICIES_LAST_UPDATED}</p>
      <p>Urgent Printers (&ldquo;we&rdquo;, &ldquo;our&rdquo;, &ldquo;us&rdquo;) is committed to protecting your personal information in accordance with the <strong>Information Technology Act, 2000</strong> and the <strong>Digital Personal Data Protection Act, 2023</strong>.</p>
      <h2>Information We Collect</h2>
      <ul>
        <li><strong>Account data</strong> — name, email address, mobile number when you register</li>
        <li><strong>Order data</strong> — delivery address, order history, payment method (we do not store full card details)</li>
        <li><strong>Usage data</strong> — pages visited, device type, browser via cookies</li>
        <li><strong>Artwork files</strong> — files you upload for printing, stored securely and kept as long as we need them for your order and for reorders (see Data Retention)</li>
        <li><strong>WhatsApp chat data</strong> — if you message us on WhatsApp, your WhatsApp number (or WhatsApp user ID), profile name, messages and any files you send</li>
      </ul>
      <h2>How We Use Your Information</h2>
      <ul>
        <li>To process and deliver your orders</li>
        <li>To send order updates by email, and by WhatsApp if you opt in. Replying STOP stops WhatsApp order updates, and you can still message us</li>
        <li>To answer your WhatsApp messages and help with your orders. Some replies are automatic menu replies, and our staff can read and answer your chats</li>
        <li>To improve our services and personalise your experience</li>
        <li>To comply with legal obligations under Indian law</li>
      </ul>
      <h2>Data Sharing</h2>
      <p>We do not sell your personal data. We share it only with the services that help us run the shop, each under its own privacy policy:</p>
      <ul>
        <li><strong>Razorpay</strong> — to take online payments.</li>
        <li><strong>Our shipping partner</strong> — to deliver your order.</li>
        <li><strong>Meta (WhatsApp)</strong> — to send order messages, only if you opt in, and to carry your chats with us if you message us on WhatsApp.</li>
        <li><strong>Google Firebase</strong> — for sign-in and phone verification.</li>
        <li><strong>Microsoft Clarity</strong> — to see how the site is used, only if you accept analytics cookies (see the Cookie Policy).</li>
        <li><strong>Our email delivery provider</strong> — to send order and account emails.</li>
        <li><strong>Legal authorities</strong> — when the law requires it.</li>
      </ul>
      <h2>Google Customer Reviews</h2>
      <p>After you place an order, we may show you a Google Customer Reviews invitation. If you choose to opt in, your email address, order number, delivery country and estimated delivery date are shared with Google, which will email you a short survey about your Urgent Printers experience. Google handles this data under its own <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>. Nothing is shared unless you opt in.</p>
      <h2>Data Retention</h2>
      <p>Account data is retained for the duration of your account. Order data is retained for 7 years as required by Indian tax law. Artwork files are kept for as long as we need them for your order and for reorders. We delete them if you ask us to at <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>. WhatsApp chats and the files sent in them are kept for 180 days, then deleted. A file we use for an order may be kept with that order.</p>
      <h2>Your Rights</h2>
      <p>You may access, correct, or request deletion of your personal data by emailing <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>.</p>
      <h2>Contact</h2>
      <p>Data Protection Officer: <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a> | {BUSINESS_ADDRESS}.</p>
      <p>Grievance Officer: {GRIEVANCE_OFFICER.name}, <a href={GRIEVANCE_OFFICER.phoneHref}>{GRIEVANCE_OFFICER.phone}</a>, <a href={`mailto:${GRIEVANCE_OFFICER.email}`}>{GRIEVANCE_OFFICER.email}</a>.</p>
    </article>
  );
}
