import { categoryOf } from "./categories.ts";
import { canOrder, type NearbyVendor, type Product } from "./vendors.ts";

export type SearchFilters = { q: string; cat: string | null; openOnly: boolean };

// Filters the nearby vendors and their food by keyword, category and "open now".
// Vendors stay nearest first; food is sorted by its vendor's distance.
// A vendor matches when its own details match the words, or any of its food in the
// chosen category does.
export function searchNearby(
  vendors: NearbyVendor[],
  products: Product[],
  { q, cat, openOnly }: SearchFilters,
): { vendors: NearbyVendor[]; products: Product[] } {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (text: string) => {
    const t = text.toLowerCase();
    return words.every((w) => t.includes(w));
  };
  const byId = new Map(vendors.map((v) => [v.id, v]));
  const rank = new Map(vendors.map((v, i) => [v.id, i]));

  const inCat = (p: Product) => !cat || p.category === cat;
  const productText = (p: Product) =>
    [p.name, p.description, categoryOf(p.category)?.name].filter(Boolean).join(" ");

  const foundProducts = products
    .filter((p) => {
      const v = byId.get(p.vendor_id);
      if (!v || !inCat(p)) return false;
      if (openOnly && !canOrder(v)) return false;
      return hit(`${productText(p)} ${v.name}`);
    })
    .sort((a, b) => (rank.get(a.vendor_id) ?? 0) - (rank.get(b.vendor_id) ?? 0));

  const foundVendors = vendors.filter((v) => {
    if (openOnly && !canOrder(v)) return false;
    const own = products.filter((p) => p.vendor_id === v.id && inCat(p));
    if (cat && !own.length) return false;
    const vendorText = [v.name, v.tagline, v.vendor_type, v.area, v.city].filter(Boolean).join(" ");
    return hit(vendorText) || own.some((p) => hit(productText(p)));
  });

  return { vendors: foundVendors, products: foundProducts };
}
