import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

// The app font. globals.css points --font-sans at this variable.
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Klows",
  description:
    "Order home-cooked food from local vendors in Imus, Cavite. Pickup or seller delivery, cash only.",
  // Step 15b: opened from the iPhone Home Screen it runs like an app (needed for push there).
  appleWebApp: { capable: true, title: "Klows", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Matches the white headers (--color-surface). Next needs a literal value here.
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
