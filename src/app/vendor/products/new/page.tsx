import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require-role";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Add product · Klows" };

export default async function NewProductPage() {
  await requireRole("vendor");
  return <ProductForm product={null} />;
}
