import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";
import { parseGroup } from "@/lib/vendor-orders";
import { OrdersBoard } from "./orders-board";

export const metadata: Metadata = { title: "Orders · Klows" };

// All of the vendor's orders, filtered by New / Active / Completed / Declined or cancelled.
export default async function VendorOrdersPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  await requireRole("vendor");
  const { f } = await searchParams;
  return <OrdersBoard group={parseGroup(f)} />;
}
