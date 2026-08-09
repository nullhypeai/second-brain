import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { BrainMark } from "@/components/brain-mark";
import { brand } from "@/lib/brand";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Per-instance identity so the tab title, theme colour, and installed app name make it
// obvious which brain is open. See lib/brand.ts.
const BRAND = brand();

export const metadata: Metadata = {
  title: BRAND.name,
  description: BRAND.description,
  manifest: "/manifest.webmanifest",
};

export const viewport = {
  themeColor: BRAND.themeColor,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-neutral-50 dark:bg-neutral-950">
        <header className="sticky top-0 z-10 border-b border-neutral-200 bg-neutral-50/80 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/80">
          <nav className="mx-auto flex w-full max-w-2xl items-center gap-4 px-4 py-3">
            <Link
              href="/"
              className="flex items-center gap-2 text-sm font-semibold"
            >
              <BrainMark size={20} className="shrink-0" />
              <span className={BRAND.accentClass}>{BRAND.name}</span>
            </Link>
            <div className="ml-auto flex gap-1 text-sm">
              <Link
                href="/"
                className="rounded-full px-3 py-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                Capture
              </Link>
              <Link
                href="/wiki"
                className="rounded-full px-3 py-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                Wiki
              </Link>
              <Link
                href="/chat"
                className="rounded-full px-3 py-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                Ask
              </Link>
            </div>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
