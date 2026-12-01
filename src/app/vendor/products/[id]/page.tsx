import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TopBar } from "@/components/ui/top-bar";
import { requireRole } from "@/lib/auth/require-role";
import { PRODUCT_COLUMNS, isUuid, numericProduct, type Product, type ProductRow } from "@/lib/vendors";
import { OPTION_GROUP_COLUMNS, toGroups, type OptionGroup } from "@/lib/product-options";
import { getMyStore } from "../../my-store";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Edit product · Klows" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRole("vendor");
  const { id } = await params;
  if (!isUuid(id)) return <NotFound />;

  let product: Product | null;
  let groups: OptionGroup[] = [];
  try {
    const store = await getMyStore(supabase);
    if (!store) return null; // the layout shows "Set up your store"
    // Only this store's products (anyone can read products, so filter by store).
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("id", id)
      .eq("vendor_id", store.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    product = data ? numericProduct(data as ProductRow) : null;
    if (product) {
      const res = await supabase.from("option_groups").select(OPTION_GROUP_COLUMNS).eq("product_id", id);
      if (res.error) throw new Error(res.error.message);
      groups = toGroups((res.data ?? []) as Parameters<typeof toGroups>[0]);
    }
  } catch (err) {
    console.error("Loading the product failed:", err);
    return (
      <main>
        <TopBar title="Edit product" fallback="/vendor/products" />
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load this product"
          actions={
            <Link href={`/vendor/products/${id}`} className={buttonClass()}>
              Try again
            </Link>
          }
        >
          Check your connection and try again.
        </EmptyState>
      </main>
    );
  }
  if (!product) return <NotFound />;
  return <ProductForm product={product} groups={groups} />;
}

function NotFound() {
  return (
    <main>
      <TopBar title="Edit product" fallback="/vendor/products" />
      <EmptyState
        emoji="🍽️"
        tone="yellow"
        title="That product isn't in your store"
        actions={
          <Link href="/vendor/products" className={buttonClass()}>
            See your products
          </Link>
        }
      >
        It may have been removed.
      </EmptyState>
    </main>
  );
}
