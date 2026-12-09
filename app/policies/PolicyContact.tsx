import { CONTACT_PHONE_DISPLAY, CONTACT_PHONE_HREF, SUPPORT_EMAIL } from "@/lib/seo/site";

/** One line on every policy page that needs it: how to reach support. */
export function PolicyContactLine({ lead = "Questions?" }: { lead?: string }) {
  return (
    <p>
      {lead} Call <a href={CONTACT_PHONE_HREF}>{CONTACT_PHONE_DISPLAY}</a> or email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
    </p>
  );
}
