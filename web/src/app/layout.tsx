// The frame around every page: title, fonts, navigation and styles.
// Next.js uses it for all screens.
import { Baloo_2, Mukta } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

// Both come from Ek Type, a foundry in Mumbai.
const display = Baloo_2({ subsets: ["latin"], weight: ["600", "700"], variable: "--display" });
const text = Mukta({ subsets: ["latin"], weight: ["400", "600"], variable: "--text" });

export const metadata = { title: "Tomato", description: "A food delivery city, live" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`}>
      <body>
        <nav>
          <Link href="/">Tomato</Link>
          <Link href="/customer">Customer</Link>
          <Link href="/restaurant">Restaurant</Link>
          <Link href="/rider">Rider</Link>
        </nav>
        <main>{children}</main>
      </body>
    </html>
  );
}
