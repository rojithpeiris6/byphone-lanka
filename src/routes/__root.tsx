import { supabase } from "@/integrations/supabase/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Header, BottomNav, Footer } from "@/components/layout";
import { DiscountGiftPopup } from "@/components/DiscountGiftPopup";
import { CartDrawer } from "@/components/CartDrawer";
import { Toaster } from "@/components/ui/sonner";
import { AdminAuthProvider } from "@/lib/admin-auth";
import { CustomerAuthProvider } from "@/lib/auth";
import { AuthModal } from "@/components/AuthModal";
import { useAuthModalStore } from "@/lib/auth-modal-store";
import { CONSENT_BOOTSTRAP } from "@/lib/tracking/consent";
import { usePageTracking } from "@/lib/tracking";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      {/* Hoisted into <head> by React 19. Covers 404s thrown from route loaders
          (e.g. a missing product), where route head() logic doesn't run. */}
      <title>Page not found | buyphone.lk</title>
      <meta name="robots" content="noindex, follow" />
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-extrabold text-primary">404</h1>
        <h2 className="mt-4 text-xl font-semibold">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">This page didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground">Something went wrong. Try refreshing.</p>
        <div className="mt-6 flex justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-accent"
          >
            Home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: ({ matches }) => {
    // 404s (unknown URLs or a route that threw notFound()) must not be indexed
    const isNotFound = matches.some((m: any) => m.status === "notFound" || m.globalNotFound);
    return {
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: isNotFound ? "Page not found | buyphone.lk" : "buyphone.lk | Top Smartphone Deals & Tech in Sri Lanka" },
      {
        name: "description",
        content:
          "Buy 100% genuine smartphones, tablets, smartwatches, and tech accessories at buyphone.lk. Enjoy islandwide free delivery, official warranty, and easy returns in Sri Lanka.",
      },
      {
        name: "keywords",
        content:
          "buy phones sri lanka, smartphones sri lanka, mobile phones online, apple iphone sri lanka, samsung galaxy sri lanka, tech accessories colombo, buyphone.lk",
      },
      { name: "author", content: "buyphone.lk" },
      { name: "robots", content: isNotFound ? "noindex, follow" : "index, follow" },
      { name: "theme-color", content: "#2563EB" },
      { property: "og:site_name", content: "buyphone.lk" },
      { property: "og:locale", content: "en_LK" },
      { property: "og:type", content: "website" },
      { property: "og:title", content: "buyphone.lk | Top Smartphone Deals & Tech in Sri Lanka" },
      {
        property: "og:description",
        content:
          "Buy 100% genuine smartphones, tablets, smartwatches, and tech accessories at buyphone.lk. Enjoy islandwide free delivery and official warranty.",
      },
      ...(isNotFound ? [] : [{ property: "og:url", content: "https://buyphone.lk" }]),
      { property: "og:image:alt", content: "buyphone.lk Online Store" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "buyphone.lk | Top Smartphone Deals & Tech in Sri Lanka" },
      {
        name: "twitter:description",
        content:
          "Buy 100% genuine smartphones, tablets, and tech accessories with islandwide free delivery in Sri Lanka.",
      },
    ],
    links: [
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32.png" },
      { rel: "icon", type: "image/png", sizes: "16x16", href: "/favicon-16x16.png" },
      { rel: "manifest", href: "/site.webmanifest" },
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap",
      },
    ],
    };
  },
  // Store contact details + social profiles from admin settings, for Organization schema
  loader: async () => {
    const { data } = await (supabase as any)
      .from("settings")
      .select("key, value")
      .in("key", ["store_info", "social_links"]);
    const byKey = Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value ?? {}]));
    return { storeInfo: byKey.store_info ?? {}, socialLinks: byKey.social_links ?? {} } as {
      storeInfo: { email?: string; phone?: string; address?: string };
      socialLinks: { facebook?: string; instagram?: string; tiktok?: string; whatsapp?: string };
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  const org = Route.useLoaderData() as
    | { storeInfo: { email?: string; phone?: string; address?: string }; socialLinks: Record<string, string | undefined> }
    | undefined;
  const isUrl = (v?: string) => !!v && /^https?:\/\/[^/]+\.[a-z]{2,}\/./i.test(v) && !v.includes("...");
  const sameAs = [org?.socialLinks.facebook, org?.socialLinks.instagram, org?.socialLinks.tiktok].filter(isUrl);
  const whatsapp = org?.socialLinks.whatsapp?.replace(/\D/g, "");
  if (whatsapp && whatsapp.length >= 9) sameAs.push(`https://wa.me/${whatsapp}`);
  const email = org?.storeInfo.email?.trim();
  const telephone = org?.storeInfo.phone?.trim();
  const streetAddress = org?.storeInfo.address?.trim();
  return (
    <html lang="en">
      <head>
        <script dangerouslySetInnerHTML={{ __html: CONSENT_BOOTSTRAP }} />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(w,d,s,l,i){if(w.__buyphoneGtmLoaded)return;w.__buyphoneGtmLoaded=true;w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});if((w.google_tags_first_party||[]).indexOf(i)!==-1)return;var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-5NC48789');`,
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "WebSite",
                  "@id": "https://buyphone.lk/#website",
                  url: "https://buyphone.lk/",
                  name: "buyphone.lk",
                  description: "Top Smartphone Deals & Tech in Sri Lanka",
                  potentialAction: [
                    {
                      "@type": "SearchAction",
                      target: {
                        "@type": "EntryPoint",
                        urlTemplate: "https://buyphone.lk/shop?brand={search_term_string}",
                      },
                      "query-input": "required name=search_term_string",
                    },
                  ],
                },
                {
                  "@type": "Organization",
                  "@id": "https://buyphone.lk/#organization",
                  name: "buyphone.lk",
                  url: "https://buyphone.lk/",
                  logo: {
                    "@type": "ImageObject",
                    url: "https://buyphone.lk/android-chrome-512x512.png",
                  },
                  description:
                    "Sri Lanka's premier online destination for 100% genuine smartphones and tech accessories.",
                  address: {
                    "@type": "PostalAddress",
                    ...(streetAddress ? { streetAddress } : {}),
                    addressLocality: "Colombo",
                    addressCountry: "LK",
                  },
                  contactPoint: {
                    "@type": "ContactPoint",
                    contactType: "customer service",
                    ...(email ? { email } : {}),
                    ...(telephone ? { telephone } : {}),
                    areaServed: "LK",
                    availableLanguage: ["English", "Sinhala"],
                  },
                  ...(email ? { email } : {}),
                  ...(telephone ? { telephone } : {}),
                  ...(sameAs.length ? { sameAs } : {}),
                },
              ],
            }),
          }}
        />
        <HeadContent />
      </head>
      <body>
        <noscript
          dangerouslySetInnerHTML={{
            __html: `<iframe src="https://www.googletagmanager.com/ns.html?id=GTM-5NC48789" height="0" width="0" style="display:none;visibility:hidden"></iframe>`,
          }}
        />
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  usePageTracking();
  const { queryClient } = Route.useRouteContext();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isPlainLayout = path.startsWith("/admin") || path === "/notifications";

  const authModalOpen = useAuthModalStore((s) => s.isOpen);
  const authModalClose = useAuthModalStore((s) => s.close);

  return (
    <QueryClientProvider client={queryClient}>
      <AdminAuthProvider>
        <CustomerAuthProvider>
          {isPlainLayout ? (
            <>
              <Outlet />
              <Toaster position="top-center" richColors />
            </>
          ) : (
            <div className="min-h-screen flex flex-col">
              <Header />
              <main className="flex-1 pb-20 lg:pb-0">
                <Outlet />
              </main>
              <Footer />
              <BottomNav />
              <CartDrawer />
              <DiscountGiftPopup />
              <AuthModal open={authModalOpen} onOpenChange={(open) => !open && authModalClose()} />
              <Toaster position="top-center" richColors />
            </div>
          )}
        </CustomerAuthProvider>
      </AdminAuthProvider>
    </QueryClientProvider>
  );
}
