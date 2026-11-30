// Product categories. Ids match the CHECK constraint on products.category and
// seed/klows-seed.json; names and icons come from the seed, tile colors from the prototype.

export type Tone = "yellow" | "peach" | "mint" | "lilac" | "sand" | "sky" | "pink" | "teal";

export type Category = {
  id: string;
  name: string;
  short: string;
  icon: string;
  tone: Tone;
};

export const CATEGORIES: Category[] = [
  { id: "rice", name: "Rice meals", short: "Rice meals", icon: "🍛", tone: "yellow" },
  { id: "noodles", name: "Pancit & pasta", short: "Pancit", icon: "🍜", tone: "peach" },
  { id: "trays", name: "Party trays", short: "Party trays", icon: "🥘", tone: "mint" },
  { id: "merienda", name: "Merienda & kakanin", short: "Merienda", icon: "🍡", tone: "lilac" },
  { id: "street", name: "Street food", short: "Street food", icon: "🍢", tone: "sand" },
  { id: "bread", name: "Breads & pastries", short: "Breads", icon: "🥐", tone: "sky" },
  { id: "cakes", name: "Cakes & desserts", short: "Desserts", icon: "🍰", tone: "pink" },
  { id: "drinks", name: "Drinks & palamig", short: "Drinks", icon: "🥤", tone: "teal" },
];

export function categoryOf(id: string): Category | undefined {
  return CATEGORIES.find((c) => c.id === id);
}

export function isCategoryId(id: string | null | undefined): id is string {
  return !!id && CATEGORIES.some((c) => c.id === id);
}

// Soft tile colors (full Tailwind class names, so Tailwind finds them in this file).
export const TONE_CLASS: Record<Tone, string> = {
  yellow: "bg-[#FFE7A3]",
  peach: "bg-[#FFD6BF]",
  mint: "bg-[#CFEBD3]",
  lilac: "bg-[#E2D8F6]",
  sand: "bg-[#F0E2C4]",
  sky: "bg-[#CBE6F4]",
  pink: "bg-[#F9D2DC]",
  teal: "bg-[#C6EAE2]",
};

const TONES = Object.keys(TONE_CLASS) as Tone[];

// A stable tile color for a vendor, picked from its id.
export function toneFor(id: string): Tone {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}
