import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import { PageShell } from "@/components/page-shell";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Creator Studio", template: "%s | Creator Studio" },
  description: "Your story. Your style. Your creativity. We handle the production.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={archivo.variable} suppressHydrationWarning>
      <head>
        {/* Entrance animations only hide content once JavaScript is running (see components/reveal.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('reveal-ready')" }} />
      </head>
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        <SiteHeader />
        <main id="main"><PageShell>{children}</PageShell></main>
      </body>
    </html>
  );
}
