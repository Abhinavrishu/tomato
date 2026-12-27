import { Baloo_2, Mukta } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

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
