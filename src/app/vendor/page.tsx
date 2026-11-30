import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";
import { Dashboard } from "./dashboard";

export const metadata: Metadata = { title: "Dashboard · Klows" };

// Vendor dashboard: open switch, today's numbers, and new / active / completed orders.
export default async function VendorDashboardPage() {
  await requireRole("vendor");
  return <Dashboard />;
}
