import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import Script from "next/script";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";
import { MetaPixelPageView } from "@/components/analytics/MetaPixelPageView";
import DevBanner from "@/components/DevBanner";
import AccountBar from "@/components/AccountBar";
import { isDevSafeMode } from "@/lib/env/devSafeMode";

export const metadata: Metadata = {
  title: {
    default: "Buy Supplements Online backed by your blood work | Uveraa",
    template: "%s | Uveraa",
  },
  description:
    "Uveraa brings personalized nutrition, AI-driven insights, and clinically governed tools into one simple, beautiful health experience.",
  icons: {
    icon: "/icon.png",
    shortcut: "/favicon.ico",
    apple: "/icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Android used to leave the layout viewport full height behind the keyboard, so fixed bars
  // and sticky headers sat underneath it and the page looked broken while typing. Resizing the
  // content instead keeps every layout honest about the space it actually has.
  interactiveWidget: "resizes-content",
};

const META_PIXEL_ID = "936431505844161";
const GTM_ID = "GTM-P8DVJGCQ";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Dev runs on a copy of production data: mark every page, and keep its traffic out of the
  // live analytics, ad pixel and session recordings (Clarity would record real customer data).
  const devMode = isDevSafeMode();

  return (
    <html lang="en" data-dev-banner={devMode ? "on" : undefined}>
      <head>
        {/* Google Tag Manager — as high in the head as possible; skipped on dev like the other analytics */}
        {!devMode && (
          <script
            dangerouslySetInnerHTML={{
              __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${GTM_ID}');`,
            }}
          />
        )}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* Single stylesheet for every web font the app uses */}
        <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300..700;1,300..700&family=Host+Grotesk:ital,wght@0,300..800;1,300..800&family=DM+Serif+Display:ital@0;1&family=DM+Sans:wght@300;400;500;600;700&family=DM+Mono:wght@400;500&family=Playfair+Display:ital,wght@0,400;0,500;1,400&display=swap" rel="stylesheet" />
      </head>
      <body className="antialiased">
        {!devMode && (
          <noscript>
            <iframe
              src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
            />
          </noscript>
        )}
        {devMode && <DevBanner />}
        {!devMode && (
        <>
        <noscript>
          <img
            height={1}
            width={1}
            style={{ display: "none" }}
            alt=""
            src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`}
          />
        </noscript>
        {/* Analytics — loaded after hydration so they never block first paint */}
        <Script
          src="https://www.googletagmanager.com/gtag/js?id=G-TZHRZ872LM"
          strategy="afterInteractive"
        />
        <Script id="ga-init" strategy="afterInteractive">
          {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'G-TZHRZ872LM');`}
        </Script>
        <Script id="clarity-init" strategy="lazyOnload">
          {`(function(c,l,a,r,i,t,y){
    c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
    t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
    y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
})(window, document, "clarity", "script", "w19iukbpe0");`}
        </Script>
        <Script id="meta-pixel-init" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '${META_PIXEL_ID}');`}
        </Script>
        <Suspense fallback={null}>
          <MetaPixelPageView />
        </Suspense>
        </>
        )}
        <AuthProvider>
          <AccountBar />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
