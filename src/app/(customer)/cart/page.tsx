import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";
import { CartClient } from "./cart-client";

export const metadata: Metadata = { title: "Cart · Klows" };

// The cart lives in the browser (per user), so the page itself is a client component.
export default async function CartPage() {
  await requireRole("customer");
  return <CartClient />;
}
