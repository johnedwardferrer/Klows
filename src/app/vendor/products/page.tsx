import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { requireRole } from "@/lib/auth/require-role";
import { PRODUCT_COLUMNS, numericProduct, type Product, type ProductRow } from "@/lib/vendors";
import { getMyStore } from "../my-store";
import { ProductList } from "./product-list";

export const metadata: Metadata = { title: "Products · Klows" };

// The vendor's menu: every product with an Available switch, plus Add and Edit.
export default async function VendorProductsPage() {
  const { supabase } = await requireRole("vendor");

  let products: Product[];
  try {
    const store = await getMyStore(supabase);
    if (!store) return null; // the layout shows "Set up your store"
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("vendor_id", store.id)
      .order("name");
    if (error) throw new Error(error.message);
    products = ((data ?? []) as ProductRow[]).map(numericProduct);
  } catch (err) {
    console.error("Loading products failed:", err);
    return (
      <main>
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load your products"
          actions={
            <Link href="/vendor/products" className={buttonClass()}>
              Try again
            </Link>
          }
        >
          Check your connection and try again.
        </EmptyState>
      </main>
    );
  }

  return <ProductList initial={products} />;
}
