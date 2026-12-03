import type { Metadata } from "next";
import Link from "next/link";
import { Aperture } from "lucide-react";
import { AuthGate } from "@/components/auth-gate";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Creator Studio", template: "%s | Creator Studio" },
  description: "Your story. Your style. Your creativity. We handle the production.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        <header className="site-header">
          <Link href="/" className="brand"><Aperture size={23} aria-hidden="true" /> Creator Studio</Link>
          <nav aria-label="Main navigation">
            <Link href="/dashboard">Projects</Link>
            <Link href="/library">Style library</Link>
            <Link href="/onboarding">Creative profiles</Link>
          </nav>
        </header>
        <main id="main" className="shell"><AuthGate>{children}</AuthGate></main>
      </body>
    </html>
  );
}
