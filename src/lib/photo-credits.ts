// Step 19: credits for the seeded product photos (seed/photos/credits.json, also used by the
// seed script), shown at /credits. Pure: no Next imports.
import credits from "../../seed/photos/credits.json";
import seed from "../../seed/klows-seed.json";

export type PhotoCredit = {
  file: string;
  title: string;
  author: string;
  license: string; // "CC BY-SA 4.0", "CC0", "Public domain", "Pexels License" or "Own photo"
  license_url: string | null;
  source: string | null;
};

export type CreditRow = PhotoCredit & { dishes: string[] };

// Each photo with the seeded products that use it (names once each, seed order).
export function creditRows(
  list: PhotoCredit[] = credits as PhotoCredit[],
  products: { name: string; photo?: string }[] = seed.products as { name: string; photo?: string }[],
): CreditRow[] {
  return list
    .map((c) => ({ ...c, dishes: [...new Set(products.filter((p) => p.photo === c.file).map((p) => p.name))] }))
    .filter((c) => c.dishes.length > 0)
    .sort((a, b) => a.dishes[0].localeCompare(b.dishes[0]));
}

// "Photo by X" for our own photos, else "by X" (the author as Wikimedia Commons gives it).
export function creditLine(c: PhotoCredit): string {
  return c.license === "Own photo" ? `Photo by ${c.author}` : `by ${c.author}`;
}
