// Checks for the vendor's product, store and hours forms, plus product photo rules.
// Pure functions (no imports except categories), so scripts/test-vendor.ts can test them.
// The browser checks first for quick feedback; the Server Actions check again; and the
// database (constraints, RLS, set_my_hours()) is still the final word.
import { DEFAULT_DELIVERY_KM, MAX_DELIVERY_KM, MIN_DELIVERY_KM, parseDeliveryKm } from "./delivery.ts";
import { CATEGORIES } from "./categories.ts";

export type FieldErrors<K extends string> = Partial<Record<K, string>>;
export type Checked<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };

// Emojis to pick for a product without a photo (from reference/prototype.html).
export const EMOJI_CHOICES = [
  "🍛", "🍗", "🍲", "🍖", "🥘", "🍜", "🍝", "🥟", "🍢", "🍡", "🍌", "🍠", "🍮", "🍘",
  "🍚", "🥮", "🍞", "🥐", "🥖", "🧁", "🍰", "🎂", "🍪", "🍫", "🥧", "🍩", "🥥", "🐟",
  "🥩", "🥚", "🍆", "🥤", "🌽", "🌭", "🍧", "🧀", "🥗", "🍳", "🍓", "🥓", "🍽️",
];

const MAX_PRICE = 100_000;

// "1,250", "₱120.50", " 45 " -> number; anything else (or more than 2 decimals) -> null.
export function parseMoney(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && Math.round(value * 100) === value * 100 ? value : null;
  if (typeof value !== "string") return null;
  const s = value.replace(/[₱,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Number(s);
}

// Whole numbers only ("12" -> 12); anything else -> null.
export function parseWhole(value: unknown): number | null {
  if (typeof value === "number") return Number.isSafeInteger(value) ? value : null;
  if (typeof value !== "string" || !/^\s*\d{1,6}\s*$/.test(value)) return null;
  return Number(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

// --- Products ---

export type ProductInput = {
  name: string;
  description: string;
  price: string | number;
  category: string;
  emoji: string;
  is_available: boolean;
  popular: boolean;
};

export type ProductValues = {
  name: string;
  description: string | null;
  price: number;
  category: string;
  emoji: string;
  is_available: boolean;
  popular: boolean;
};

export type ProductField = keyof ProductInput;

export function checkProduct(input: Partial<Record<ProductField, unknown>>): Checked<ProductValues, ProductField> {
  const errors: FieldErrors<ProductField> = {};
  const name = text(input.name);
  const description = text(input.description);
  const price = parseMoney(input.price);
  const category = text(input.category);
  const emoji = text(input.emoji);

  if (!name) errors.name = "Enter the product name.";
  else if (name.length > 60) errors.name = "Keep the name to 60 characters or fewer.";
  if (description.length > 200) errors.description = "Keep the description to 200 characters or fewer.";
  if (price === null || price <= 0) errors.price = "Enter a price, for example 120.";
  else if (price > MAX_PRICE) errors.price = "That price looks too high. Check it and try again.";
  if (!CATEGORIES.some((c) => c.id === category)) errors.category = "Pick a category.";
  if (!emoji || emoji.length > 16) errors.emoji = "Pick a picture.";

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name,
      description: description || null,
      price: price!,
      category,
      emoji,
      is_available: input.is_available === true,
      popular: input.popular === true,
    },
  };
}

// --- Product photos (Storage bucket "product-photos", folder = the vendor's user id) ---

export const PHOTO_BUCKET = "product-photos";
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export function photoFileProblem(file: { type: string; size: number }): string | null {
  if (!PHOTO_TYPES.includes(file.type)) return "Use a JPG, PNG or WebP photo.";
  if (file.size > MAX_PHOTO_BYTES) return "That photo is bigger than 5 MB. Pick a smaller one.";
  return null;
}

function photoPrefix(supabaseUrl: string): string {
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${PHOTO_BUCKET}/`;
}

// "<user id>/<file>" inside the bucket, or null when the URL isn't one of this vendor's photos.
export function ownPhotoPath(url: string, supabaseUrl: string, userId: string): string | null {
  const prefix = photoPrefix(supabaseUrl);
  if (!url.startsWith(prefix)) return null;
  const path = url.slice(prefix.length);
  const [folder, file, ...rest] = path.split("/");
  if (folder !== userId || rest.length || !file || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(file)) return null;
  return path;
}

export function photoUrlFor(path: string, supabaseUrl: string): string {
  return photoPrefix(supabaseUrl) + path;
}

// --- Store details ---

export type StoreInput = {
  name: string;
  vendor_type: string;
  tagline: string;
  description: string;
  area: string;
  city: string;
  region: string;
  pickup_address: string;
  contact_phone: string;
  offers_pickup: boolean;
  offers_delivery: boolean;
  delivery_fee: string | number;
  min_order: string | number;
  prep_minutes: string | number;
  // Step 16: "I deliver within X km" (1-10). Missing = 3 (the database default).
  delivery_radius_km?: string | number;
};

export type StoreValues = {
  name: string;
  vendor_type: string | null;
  tagline: string | null;
  description: string | null;
  area: string | null;
  city: string | null;
  region: string | null;
  pickup_address: string | null;
  contact_phone: string | null;
  offers_pickup: boolean;
  offers_delivery: boolean;
  delivery_fee: number;
  min_order: number;
  prep_minutes: number;
  delivery_radius_km: number;
};

export type StoreField = keyof StoreInput;

const TEXT_LIMITS: [Exclude<StoreField, "name">, number][] = [
  ["vendor_type", 40],
  ["tagline", 90],
  ["description", 300],
  ["area", 60],
  ["city", 60],
  ["region", 60],
  ["pickup_address", 200],
  ["contact_phone", 30],
];

export function checkStore(input: Partial<Record<StoreField, unknown>>): Checked<StoreValues, StoreField> {
  const errors: FieldErrors<StoreField> = {};
  const name = text(input.name);
  if (!name) errors.name = "Enter your store name.";
  else if (name.length > 60) errors.name = "Keep the name to 60 characters or fewer.";

  const texts: Record<string, string | null> = {};
  for (const [field, max] of TEXT_LIMITS) {
    const v = text(input[field]);
    if (v.length > max) errors[field] = `Keep this to ${max} characters or fewer.`;
    texts[field] = v || null;
  }

  const offers_pickup = input.offers_pickup === true;
  const offers_delivery = input.offers_delivery === true;
  if (!offers_pickup && !offers_delivery) errors.offers_delivery = "Turn on pickup, delivery, or both.";
  if (offers_pickup && !texts.pickup_address) {
    errors.pickup_address = "Enter where customers pick up. They see it only after you accept.";
  }

  const fee = parseMoney(input.delivery_fee);
  if (fee === null || fee > 10_000) errors.delivery_fee = "Enter a delivery fee, or 0 for free delivery.";
  const min = parseMoney(input.min_order);
  if (min === null || min > MAX_PRICE) errors.min_order = "Enter a minimum order, or 0 for none.";
  const prep = parseWhole(input.prep_minutes);
  if (prep === null || prep > 1440) errors.prep_minutes = "Enter the minutes you need, from 0 to 1440.";
  const radius =
    input.delivery_radius_km === undefined || input.delivery_radius_km === null
      ? DEFAULT_DELIVERY_KM
      : parseDeliveryKm(input.delivery_radius_km);
  if (radius === null) {
    errors.delivery_radius_km = `Pick how far you deliver, from ${MIN_DELIVERY_KM} to ${MAX_DELIVERY_KM} km.`;
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name,
      vendor_type: texts.vendor_type,
      tagline: texts.tagline,
      description: texts.description,
      area: texts.area,
      city: texts.city,
      region: texts.region,
      pickup_address: texts.pickup_address,
      contact_phone: texts.contact_phone,
      offers_pickup,
      offers_delivery,
      delivery_fee: fee!,
      min_order: min!,
      prep_minutes: prep!,
      delivery_radius_km: radius!,
    },
  };
}

// --- Daily capacity (orders per day) ---

export const MAX_CAPACITY = 999;

export function capacityProblem(value: unknown): string | null {
  const n = parseWhole(value);
  if (n === null || n < 1 || n > MAX_CAPACITY) return `Enter a number of orders from 1 to ${MAX_CAPACITY}.`;
  return null;
}

// --- Operating hours (local times in the store's time zone) ---

export type HoursRange = { day_of_week: number; opens: string; closes: string };

export const MAX_RANGES_PER_DAY = 4;

const TIME = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

// "08:00:00" -> "08:00" (what <input type="time"> uses).
export function shortTime(value: string): string {
  return value.slice(0, 5);
}

export type HoursCode = "INVALID_HOURS" | "OVERLAPPING_HOURS" | "TOO_MANY_RANGES";

// Problems by day (0 = Sunday), empty when the hours are fine. Mirrors set_my_hours().
export function hoursProblems(ranges: HoursRange[]): Partial<Record<number, HoursCode>> {
  const problems: Partial<Record<number, HoursCode>> = {};
  for (let day = 0; day < 7; day++) {
    const list = ranges.filter((r) => r.day_of_week === day);
    if (list.length > MAX_RANGES_PER_DAY) {
      problems[day] = "TOO_MANY_RANGES";
      continue;
    }
    if (list.some((r) => !TIME.test(r.opens) || !TIME.test(r.closes) || shortTime(r.opens) >= shortTime(r.closes))) {
      problems[day] = "INVALID_HOURS";
      continue;
    }
    const sorted = [...list].sort((a, b) => a.opens.localeCompare(b.opens));
    if (sorted.some((r, i) => i > 0 && shortTime(r.opens) < shortTime(sorted[i - 1].closes))) {
      problems[day] = "OVERLAPPING_HOURS";
    }
  }
  if (ranges.some((r) => !Number.isInteger(r.day_of_week) || r.day_of_week < 0 || r.day_of_week > 6)) {
    problems[0] = problems[0] ?? "INVALID_HOURS";
  }
  return problems;
}

// --- Overnight hours (e.g. 5:00 PM – 6:00 AM) ---
// The database keeps only same-day ranges (opens < closes). The hours editor lets a vendor
// type one overnight range and saves it as two: that day until 23:59 and the next day from
// 00:00 (how the seeded night stores are stored). Loading joins such pairs back into one row.

export const END_OF_DAY = "23:59";
const START_OF_DAY = "00:00";

export function isOvernight(r: HoursRange): boolean {
  return TIME.test(r.opens) && TIME.test(r.closes) && shortTime(r.closes) < shortTime(r.opens);
}

// Editor rows -> what set_my_hours() stores. Closing at 00:00 means "until midnight" (23:59).
export function splitOvernight(rows: HoursRange[]): HoursRange[] {
  return rows.flatMap((r) => {
    if (!isOvernight(r)) return [r];
    const evening = { ...r, closes: END_OF_DAY };
    if (shortTime(r.closes) === START_OF_DAY) return [evening];
    return [evening, { day_of_week: (r.day_of_week + 1) % 7, opens: START_OF_DAY, closes: r.closes }];
  });
}

// Stored ranges -> editor rows: a range ending 23:59 and a next-day range from 00:00 that
// closes before the first one opens become one overnight row. splitOvernight() undoes it.
export function joinOvernight(ranges: HoursRange[]): HoursRange[] {
  const used = new Set<number>();
  const partner = new Map<number, number>();
  ranges.forEach((r, i) => {
    if (shortTime(r.closes) !== END_OF_DAY || !TIME.test(r.opens)) return;
    const next = (r.day_of_week + 1) % 7;
    const j = ranges.findIndex(
      (m, k) =>
        k !== i &&
        !used.has(k) &&
        !partner.has(k) &&
        m.day_of_week === next &&
        shortTime(m.opens) === START_OF_DAY &&
        TIME.test(m.closes) &&
        shortTime(m.closes) > START_OF_DAY &&
        shortTime(m.closes) < shortTime(r.opens),
    );
    if (j !== -1 && !used.has(i)) {
      partner.set(i, j);
      used.add(j);
    }
  });
  return ranges.flatMap((r, i) => {
    if (used.has(i)) return [];
    const j = partner.get(i);
    return j === undefined ? [r] : [{ ...r, closes: ranges[j].closes }];
  });
}

export function hoursMessage(code: string | undefined): string {
  switch (code) {
    case "INVALID_HOURS":
      return "Enter an opening and a closing time, and make them different.";
    case "OVERLAPPING_HOURS":
      return "Two time ranges on the same day overlap. Change one of them.";
    case "TOO_MANY_RANGES":
      return `Up to ${MAX_RANGES_PER_DAY} time ranges per day.`;
    case "STORE_NOT_FOUND":
      return "We couldn't find your store.";
    default:
      return "We couldn't save your hours. Check your connection and try again.";
  }
}

// --- New store (Step 13, "Set up your store") ---
// The Store tab's details + orders per day + map pin + time zone + country + hours.
// create_my_store() checks all of it again and decides.

export type NewStoreInput = StoreInput & {
  daily_capacity: string | number;
  lat: number | null;
  lng: number | null;
  timezone: string;
  country_code: string;
  hours: HoursRange[];
};

export type NewStoreField = StoreField | "daily_capacity" | "location" | "place" | "hours";

export type NewStoreValues = StoreValues & {
  daily_capacity: number;
  lat: number;
  lng: number;
  timezone: string;
  country_code: string;
};

// Shape only; the database (is_valid_timezone) knows the real list.
const TIMEZONE_SHAPE = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){0,3}$/;

export function checkPlace(timezone: unknown, country: unknown): string | null {
  if (typeof timezone !== "string" || timezone.length > 64 || !TIMEZONE_SHAPE.test(timezone)) {
    return "Pick your store's time zone.";
  }
  if (typeof country !== "string" || !/^[A-Z]{2}$/.test(country)) return "Pick your store's country.";
  return null;
}

export function checkLocation(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const r = (n: number) => Math.round(n * 1e6) / 1e6;
  return { lat: r(lat), lng: r(lng) };
}

export function checkNewStore(
  input: Partial<Record<keyof NewStoreInput, unknown>>,
): Checked<NewStoreValues & { hours: HoursRange[] }, NewStoreField> {
  const store = checkStore(input as Partial<Record<StoreField, unknown>>);
  const errors: FieldErrors<NewStoreField> = store.ok ? {} : { ...store.errors };

  const capacity = capacityProblem(input.daily_capacity);
  if (capacity) errors.daily_capacity = capacity;

  const pin = checkLocation(input.lat, input.lng);
  if (!pin) errors.location = "Set your store's spot on the map.";

  const place = checkPlace(input.timezone, input.country_code);
  if (place) errors.place = place;

  const hours = Array.isArray(input.hours) ? (input.hours as HoursRange[]) : null;
  if (!hours || hours.length === 0) errors.hours = "Add at least one opening time, so customers can order.";
  else if (Object.keys(hoursProblems(hours)).length) errors.hours = "Fix the opening hours marked in red.";

  if (Object.keys(errors).length || !store.ok) return { ok: false, errors };
  return {
    ok: true,
    value: {
      ...store.value,
      daily_capacity: parseWhole(input.daily_capacity)!,
      lat: pin!.lat,
      lng: pin!.lng,
      timezone: input.timezone as string,
      country_code: input.country_code as string,
      hours: hours!.map((h) => ({ day_of_week: h.day_of_week, opens: shortTime(h.opens), closes: shortTime(h.closes) })),
    },
  };
}

// The starting hours on the setup form: Monday to Saturday, 9:00 AM to 5:00 PM.
export const STARTER_HOURS: HoursRange[] = [1, 2, 3, 4, 5, 6].map((day) => ({
  day_of_week: day,
  opens: "09:00",
  closes: "17:00",
}));

// create_my_store() / location error codes as plain messages.
export function storeSetupMessage(code: string | undefined): string {
  switch (code) {
    case "NOT_VENDOR":
      return "Only vendor accounts can set up a store.";
    case "STORE_EXISTS":
      return "This account already has a store.";
    case "INVALID_STORE":
      return "Check the fields marked in red.";
    case "INVALID_LOCATION":
      return "Set your store's spot on the map.";
    case "INVALID_TIMEZONE":
      return "That time zone isn't available. Pick another one.";
    case "INVALID_COUNTRY":
      return "Pick your store's country.";
    case "HOURS_REQUIRED":
      return "Add at least one opening time, so customers can order.";
    case "INVALID_HOURS":
    case "OVERLAPPING_HOURS":
      return hoursMessage(code);
    default:
      return "We couldn't create your store. Check your connection and try again.";
  }
}
