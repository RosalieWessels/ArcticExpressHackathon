import type { Metadata } from "next";
import { Archivo, Marcellus } from "next/font/google";
import { PageShell } from "@/components/page-shell";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

// Display face: a Roman inscriptional serif, like lettering carved under a statue.
const marcellus = Marcellus({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-marcellus",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Atelier", template: "%s | Atelier" },
  description: "Atelier: your story, your style, your creativity. We handle the production.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${archivo.variable} ${marcellus.variable}`} suppressHydrationWarning>
      <head>
        {/* Entrance animations only hide content once JavaScript is running (see components/reveal.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('reveal-ready')" }} />
      </head>
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        <SiteHeader />
        <PageShell>{children}</PageShell>
      </body>
    </html>
  );
}
