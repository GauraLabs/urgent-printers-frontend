import type { Metadata } from "next";
import { DM_Sans } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { TokenRefreshProvider } from "@/features/auth/TokenRefreshProvider";
import { CartSyncProvider } from "@/features/cart/CartSyncProvider";
import { WishlistSyncProvider } from "@/features/wishlist/WishlistSyncProvider";
import { AnnouncementBar } from "@/components/layout/AnnouncementBar";
import { StorefrontUpdates } from "@/features/site-status/StorefrontUpdates";
import { SiteStatusBanner } from "@/components/layout/SiteStatusBanner";
import { DegradedStatusBanner } from "@/components/layout/DegradedStatusBanner";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { MainContent } from "@/components/layout/MainContent";
import { BottomInsetSpacer } from "@/components/layout/BottomInsetSpacer";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { CookieConsentBanner } from "@/components/layout/CookieConsentBanner";
import { ConsentedScripts } from "@/components/analytics/ConsentedScripts";
import { LazyCartDrawer } from "@/features/cart/LazyCartDrawer";
import { getSiteTheme } from "@/lib/api/theme";
import { DEFAULT_THEME } from "@/lib/themes";
import { COLOR_MODE_INIT_SCRIPT } from "@/lib/colorMode";
import { ColorModeSync } from "@/features/theme/ColorModeSync";
import { COOKIE_CONSENT_STORAGE_KEY } from "@/lib/consent";
import { cn } from "@/lib/utils";
import { SITE_URL } from "@/lib/seo/site";
import "./globals.css";

const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Urgent Printers — Wedding Cards, Invitations & Celebration Printing", template: "%s | Urgent Printers" },
  description: "Wedding cards and invitations, shagun envelopes, wedding essentials, welcome boards, and birthday and anniversary printing. Premium quality, delivered across India.",
  metadataBase: new URL(SITE_URL),
  openGraph: { siteName: "Urgent Printers", type: "website", locale: "en_IN" },
  twitter: { card: "summary_large_image" },
  other: { "facebook-domain-verification": "u044je9nha35ro4pu7mbsxyxop4kfw" },
};

// Blocking inline script (see lib/colorMode.ts) instead of cookies(), which
// would opt every route out of static generation.

// Same technique as COLOR_MODE_INIT_SCRIPT, applied to the cookie
// consent banner: useConsent (hooks/useConsent.ts) can't tell "accepted" or
// "rejected" apart from "undecided" until after mount, so without this the
// banner flashes visible for one frame on every reload, even for visitors
// who already chose. This runs before hydration and, if localStorage
// already holds a decided status, sets data-cookie-consent-decided on
// <html> synchronously so the CSS rule in globals.css
// ([data-cookie-consent-decided] [data-cookie-consent-banner]) hides the
// banner before the browser ever paints it. React's own status check still
// drives the real unmount shortly after — this only closes the pre-paint gap.
const CONSENT_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem(${JSON.stringify(COOKIE_CONSENT_STORAGE_KEY)});if(s==="accepted"||s==="rejected"){document.documentElement.setAttribute("data-cookie-consent-decided","");}}catch(e){}})();`;

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const presetId = await getSiteTheme();
  const brandClass = presetId === DEFAULT_THEME ? null : `theme-${presetId}`;

  return (
    <html lang="en-IN" className={cn(dmSans.variable, "h-full", brandClass)} suppressHydrationWarning>
      <body className="min-h-full flex flex-col antialiased">
        <script dangerouslySetInnerHTML={{ __html: COLOR_MODE_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: CONSENT_INIT_SCRIPT }} />
        <ColorModeSync />
        <ConsentedScripts />
        <QueryProvider>
          <TokenRefreshProvider>
          <CartSyncProvider>
          <WishlistSyncProvider>
            <StorefrontUpdates>
              <SiteStatusBanner />
              <DegradedStatusBanner />
              <AnnouncementBar />
              <Header />
              <MainContent>{children}</MainContent>
              <Footer />
              <BottomInsetSpacer />
              <MobileBottomNav />
              <CookieConsentBanner />
              <LazyCartDrawer />
              <Toaster
                richColors
                position="bottom-left"
                offset={{ bottom: "calc(var(--sticky-cta-h, 0px) + 24px)", left: 24 }}
                mobileOffset={{ bottom: "calc(var(--sticky-cta-h, 0px) + 16px)", left: 16, right: 16 }}
                toastOptions={{
                  classNames: {
                    toast: "!rounded-2xl !border-border !shadow-lg !font-sans",
                    title: "!font-semibold !text-sm",
                    description: "!text-xs",
                  },
                }}
              />
            </StorefrontUpdates>
          </WishlistSyncProvider>
          </CartSyncProvider>
          </TokenRefreshProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
