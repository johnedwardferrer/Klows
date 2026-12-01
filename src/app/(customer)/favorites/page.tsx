import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";
import { FavoritesClient } from "./favorites-client";

export const metadata: Metadata = { title: "Favorites · Klows" };

// Account > Favorites (Step 16). The list loads in the browser, which knows the customer's
// location (for distances and "Pickup only for your location").
export default async function FavoritesPage() {
  await requireRole("customer");
  return <FavoritesClient />;
}
