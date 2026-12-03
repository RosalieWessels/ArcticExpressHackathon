import type { Metadata } from "next";
import { Geist, Geist_Mono, Marcellus } from "next/font/google";
import { PageShell } from "@/components/page-shell";
import { SiteHeader } from "@/components/site-header";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

// Interface face: a precise, neutral grotesk with tabular figures, so the classical display type can carry the character.
const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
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
    <html lang="en" className={`${geist.variable} ${geistMono.variable} ${marcellus.variable}`} suppressHydrationWarning>
      <head>
        {/* Entrance animations only hide content once JavaScript is running (see components/reveal.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('reveal-ready')" }} />
      </head>
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        <TooltipProvider delayDuration={300}>
          <SiteHeader />
          <PageShell>{children}</PageShell>
        </TooltipProvider>
      </body>
    </html>
  );
}
