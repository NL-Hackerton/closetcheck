import type { Metadata, Viewport } from "next";
import { Fraunces, Geist } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], weight: ["600"] });

export const metadata: Metadata = {
  title: "ClosetCheck — try a secondhand find on with the clothes you own",
  description:
    "Before you buy, see the item on you with clothes you already own, how many new outfits it unlocks, and whether you already have something like it. Built on the Clothsy AI try-on API.",
};

export const viewport: Viewport = { themeColor: "#fbf8f3" };

const NAV = [
  { href: "/", label: "Demo", short: "Demo" },
  { href: "/check", label: "My closet", short: "Closet" },
  { href: "/widget", label: "For resale sites", short: "Resale" },
  { href: "/how-it-works", label: "How it works", short: "How" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geist.variable} ${fraunces.variable} antialiased`}>
      <body className="min-h-dvh flex flex-col font-sans">
        <header className="border-b border-line bg-paper/90 backdrop-blur sticky top-0 z-20">
          <nav className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3" aria-label="Main">
            <Link href="/" className="font-serif text-xl tracking-tight">
              Closet<span className="text-accent">Check</span>
            </Link>
            <ul className="ml-auto flex gap-0.5 text-sm">
              {NAV.map((n) => (
                <li key={n.href}>
                  <Link href={n.href} className="whitespace-nowrap rounded-full px-2 py-1.5 text-muted hover:bg-white hover:text-ink sm:px-3">
                    <span className="sm:hidden">{n.short}</span>
                    <span className="hidden sm:inline">{n.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-line px-4 py-6 text-center text-xs text-muted">
          Try-on images are AI-generated previews made with the Clothsy AI try-on API. Fit, colour and drape may differ
          from the real garment. Demo people are AI-generated, fictional adults.
        </footer>
      </body>
    </html>
  );
}
