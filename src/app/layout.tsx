import type { Metadata, Viewport } from "next";
import "./globals.css";
import localFont from "next/font/local";
import Header from "@/app/components/Header";
import SmoothScroll from "@/app/components/SmoothScroll";
import LoadingScreen from "@/app/components/LoadingScreen";

const ppEditorialNew = localFont({
  src: [
    {
      path: "../../public/fonts/PPEditorialNew-Regular.otf",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../public/fonts/editorial.otf",
      weight: "400",
      style: "italic",
    },
  ],
  variable: "--font-editorial",
  display: "swap",
});

const khTeka = localFont({
  src: [
    {
      path: "../../public/fonts/KHTekaTRIAL-Regular.otf",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../public/fonts/KHTekaTRIAL-Medium.otf",
      weight: "500",
      style: "normal",
    },
  ],
  variable: "--font-kh-teka",
  display: "swap",
});

const siteUrl = "https://talyawy-dev-v2.vercel.app";
const siteTitle = "talyawy — Youssef Eltalyawy";
const siteDescription =
  "Portfolio of Youssef Eltalyawy (talyawy): selected client work, services, and contact. Motion-heavy, 3D editorial websites built with Next.js, Three.js, and GSAP.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: siteTitle,
  description: siteDescription,
  openGraph: {
    title: siteTitle,
    description: siteDescription,
    url: siteUrl,
    siteName: "talyawy",
    type: "website",
    images: [
      {
        url: "/opengraph-image.jpg",
        width: 1200,
        height: 630,
        alt: "talyawy — Youssef Eltalyawy portfolio",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
    images: ["/opengraph-image.jpg"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${ppEditorialNew.variable} ${khTeka.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <LoadingScreen />
        <SmoothScroll>
          <Header />
          {children}
        </SmoothScroll>
      </body>
    </html>
  );
}