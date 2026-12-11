import type { Metadata, Viewport } from "next";
import "./globals.css";
import Shell from "@/components/Shell";
import PwaRegister from "@/components/PwaRegister";

export const viewport: Viewport = {
  themeColor: "#c73b82",
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
};

export const metadata: Metadata = {
  title: "MENTORIA_TEGO — Ginecologia & Obstetrícia",
  description: "Sistema clínico GO com IA clínica (Gemini 2.0 Flash · Claude) · Mentoria FEBRASGO",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "MENTORIA_TEGO",
  },
  applicationName: "MENTORIA_TEGO",
  keywords: ["ginecologia", "obstetrícia", "pré-natal", "TEGO", "FEBRASGO", "mentoria", "IA clínica"],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="MENTORIA_TEGO" />
      </head>
      <body>
        <Shell>{children}</Shell>
        <PwaRegister />
      </body>
    </html>
  );
}
