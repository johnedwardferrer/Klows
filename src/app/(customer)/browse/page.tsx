import type { Metadata } from "next";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth/require-role";
import { BrowseClient } from "./browse-client";

export const metadata: Metadata = { title: "Browse · Klows" };

// Search, categories, and a list or map of vendors within 10 km.
export default async function BrowsePage() {
  await requireRole("customer");
  return (
    <Suspense fallback={<p className="p-4 text-sm text-muted">Loading…</p>}>
      <BrowseClient />
    </Suspense>
  );
}
