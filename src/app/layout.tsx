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
  preload: false,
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

export const metadata: Metadata = {
  title: "talyawy",
  description: "Creating the kind of internet worth exploring.",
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