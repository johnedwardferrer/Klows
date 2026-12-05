import type { MetadataRoute } from "next";

// Step 15b: makes Klows installable (Add to Home Screen), which iPhones need for push
// alerts. The service worker (public/sw.js) handles only push and taps on alerts.
// Colors: the manifest needs literal values; these match --color-surface (the white
// headers, like viewport.themeColor in layout.tsx) and --color-bg / --color-primary.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Klows",
    short_name: "Klows",
    description: "Order home-cooked food from local vendors. Pickup or seller delivery, cash only.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F8F7FB",
    theme_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
