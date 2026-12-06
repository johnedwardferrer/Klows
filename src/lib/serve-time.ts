// "Can serve you" (Step 10). The customer picks when they want the food: ASAP (null) or a
// time later today. Step 21: a store that is switched on but outside its hours right now
// takes pre-orders for a time later today (its own day); ASAP still needs it open now. These pure rules say whether a vendor can have the order ready by then
// and when. place_order() runs the same rule in the database and has the final say; this
// copy lets Home, Browse, the map, the storefront and checkout show "Ready by 6:45 PM" or
// why a vendor can't serve. All store times use the vendor's own time zone.

import { formatMinutes } from "./format.ts";
import type { Hours } from "./vendors.ts";

export type Fulfillment = "pickup" | "delivery";

// closed: store switched off. closed_now: outside its hours right now. full: today's limit
// reached (Klows orders + sales outside Klows). outside_hours: not open at the chosen time
// (for ASAP: it closes before the food would be ready). too_soon: earlier than its prep time.
// no_delivery_here (Step 16): it only delivers, and not to the customer's location.
// opens_later (Step 21): ASAP at a store that is closed now but opens later today (pick a
// time to pre-order). closed_now is then only for a store with no more hours today.
export type ServeReason =
  | "closed"
  | "closed_now"
  | "opens_later"
  | "full"
  | "outside_hours"
  | "too_soon"
  | "no_delivery_here";

// preorder (Step 21): the store is outside its hours right now; opensAt = its next opening
// today (set when it is closed now and opens later today).
export type Serve =
  | { ok: true; readyAt: Date; preorder: boolean; opensAt: Date | null }
  | { ok: false; reason: ServeReason; earliest: Date; opensAt: Date | null };

export type ServeVendor = {
  is_open: boolean;
  open_now: boolean;
  full_today: boolean;
  prep_minutes: number;
  timezone: string;
  // Step 16: from nearby_vendors() / my_favorites(). Unknown (undefined) on the storefront
  // and at checkout, which check the delivery area themselves.
  delivers_here?: boolean;
};

export const DELIVERY_EXTRA_MINUTES = 15;
export const SLOT_MINUTES = 15;
const FIVE_MIN = 5 * 60_000;

// Earliest ready time when the work starts at `start` (now, or for a pre-order the store's
// opening): prep time (+15 min for delivery), rounded up to the next 5 minutes. Same as
// private.earliest_ready() / earliest_ready_at() in the database.
export function earliestReady(prepMinutes: number, fulfillment: Fulfillment, start: Date): Date {
  const extra = fulfillment === "delivery" ? DELIVERY_EXTRA_MINUTES : 0;
  const t = start.getTime() + (prepMinutes + extra) * 60_000;
  return new Date(Math.ceil(t / FIVE_MIN) * FIVE_MIN);
}

// --- Local time in a time zone ---

const formatters = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// The local date ("2026-12-01"), day of the week (0 = Sunday) and seconds since midnight.
export function localParts(at: Date, timeZone: string): { date: string; dow: number; seconds: number } {
  const p: Record<string, string> = {};
  for (const part of partsFormatter(timeZone).formatToParts(at)) p[part.type] = part.value;
  const hour = Number(p.hour) % 24;
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    dow: WEEKDAYS.indexOf(p.weekday),
    seconds: hour * 3600 + Number(p.minute) * 60 + Number(p.second),
  };
}

function toSeconds(time: string): number {
  const [h = "0", m = "0", s = "0"] = time.split(":");
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

// True when the store's local time at `at` is inside one of that day's ranges, closing time
// included (ready at 7:00 PM is fine when it closes at 7). Same as private.vendor_open_at().
export function openAt(hours: Hours[], timeZone: string, at: Date): boolean {
  const { dow, seconds } = localParts(at, timeZone);
  return hours.some(
    (h) => h.day_of_week === dow && seconds >= toSeconds(h.opens) && seconds <= toSeconds(h.closes),
  );
}

// The store's next opening later today (its own day and time zone): the earliest range of
// today that opens after the local time now, or null. Same as private.store_opens_at().
export function nextOpenToday(hours: Hours[], timeZone: string, now: Date): Date | null {
  const { dow, seconds } = localParts(now, timeZone);
  const later = hours
    .filter((h) => h.day_of_week === dow && toSeconds(h.opens) > seconds)
    .map((h) => toSeconds(h.opens));
  if (!later.length) return null;
  // Whole seconds from now to the opening (the local clock has no daylight-saving jump
  // inside one day for the zones we use; place_order() decides anyway).
  const ms = now.getTime() - (now.getTime() % 1000);
  return new Date(ms + (Math.min(...later) - seconds) * 1000);
}

// --- The rule ---

// Can this vendor have the order ready at `when` (null = ASAP)? `hours` are this vendor's
// weekly hours. ASAP needs the store open right now; a chosen time later today may be a
// pre-order (Step 21): prep then starts at the store's next opening.
export function canServe(
  v: ServeVendor,
  hours: Hours[],
  when: Date | null,
  fulfillment: Fulfillment,
  now: Date = new Date(),
): Serve {
  const opensAt = v.is_open && !v.open_now ? nextOpenToday(hours, v.timezone, now) : null;
  // Prep starts now, or for a store that is closed now at its next opening.
  const earliest = earliestReady(v.prep_minutes, fulfillment, opensAt ?? now);
  const no = (reason: ServeReason): Serve => ({ ok: false, reason, earliest, opensAt });
  if (!v.is_open) return no("closed");
  if (!v.open_now && !opensAt) return no("closed_now");
  if (v.full_today) return no("full");
  if (fulfillment === "delivery" && v.delivers_here === false) return no("no_delivery_here");
  if (when === null) {
    if (opensAt) return no("opens_later");
    return openAt(hours, v.timezone, earliest)
      ? { ok: true, readyAt: earliest, preorder: false, opensAt: null }
      : no("outside_hours");
  }
  if (
    localParts(when, v.timezone).date !== localParts(now, v.timezone).date ||
    !openAt(hours, v.timezone, when)
  ) {
    return no("outside_hours");
  }
  if (when.getTime() < earliest.getTime()) return no("too_soon");
  return { ok: true, readyAt: when, preorder: !!opensAt, opensAt };
}

// On Browse and the storefront the customer hasn't chosen pickup or delivery yet: use
// pickup when the vendor offers it (the faster one), or delivery when the "Offers delivery"
// filter is on or the vendor only delivers.
export function listFulfillment(v: { offers_pickup: boolean; offers_delivery: boolean }, deliveryFilter = false): Fulfillment {
  if (deliveryFilter && v.offers_delivery) return "delivery";
  return v.offers_pickup ? "pickup" : "delivery";
}

// The rule for every store in a list, keyed by store id.
export function serveAll(
  vendors: (ServeVendor & { id: string; offers_pickup: boolean; offers_delivery: boolean })[],
  hours: Map<string, Hours[]>,
  when: Date | null,
  deliveryFilter: boolean,
  now: Date = new Date(),
): Map<string, Serve> {
  return new Map(
    vendors.map((v) => [v.id, canServe(v, hours.get(v.id) ?? [], when, listFulfillment(v, deliveryFilter), now)]),
  );
}

// --- Choosing a time ---

// Times the customer can pick: every 15 minutes from the next quarter hour after `now`
// until the end of today (the phone's day).
export function timeSlots(now: Date, stepMinutes = SLOT_MINUTES): Date[] {
  const step = stepMinutes * 60_000;
  const first = new Date(now);
  first.setSeconds(0, 0);
  const minutes = first.getMinutes();
  first.setMinutes(minutes - (minutes % stepMinutes));
  if (first.getTime() <= now.getTime()) first.setTime(first.getTime() + step);
  const slots: Date[] = [];
  for (let t = new Date(first); t.getDate() === now.getDate(); t = new Date(t.getTime() + step)) {
    slots.push(t);
  }
  return slots;
}

// A saved choice that has already passed means ASAP.
export function liveChoice(when: Date | null, now: Date): Date | null {
  return when && when.getTime() > now.getTime() ? when : null;
}

// --- Words ---

// "2:15 PM" in the given time zone (the vendor's), or the phone's zone when none is given.
export function clock(at: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-PH", { timeZone, hour: "numeric", minute: "2-digit" }).format(at);
}

// Picker chip: "ASAP" or "Today 3:00 PM".
export function whenLabel(when: Date | null): string {
  return when ? `Today ${clock(when)}` : "ASAP";
}

// On orders (vendor and customer): "ASAP" or "For 3:00 PM" (the store's time zone).
export function requestedText(requestedAt: string | null, timeZone: string): string {
  return requestedAt ? `For ${clock(new Date(requestedAt), timeZone)}` : "ASAP";
}

// "Ready by 6:45 PM"
export function readyText(readyAt: Date, timeZone: string): string {
  return `Ready by ${clock(readyAt, timeZone)}`;
}

// Short reason for a card or map popup.
export function reasonShort(s: Extract<Serve, { ok: false }>, when: Date | null, timeZone: string): string {
  switch (s.reason) {
    case "closed":
      return "Closed";
    case "closed_now":
      return "Closed now";
    case "opens_later":
      return "Pick a time to pre-order";
    case "full":
      return "Full today";
    case "outside_hours":
      return when ? `Not open at ${clock(when, timeZone)}` : "Closes before it'd be ready";
    case "too_soon":
      return `Too soon · earliest ${clock(s.earliest, timeZone)}`;
    case "no_delivery_here":
      return "Doesn't deliver to you";
  }
}

// Full sentence for the storefront and checkout.
export function reasonText(
  s: Extract<Serve, { ok: false }>,
  when: Date | null,
  v: { name: string; prep_minutes: number; timezone: string },
): string {
  const name = v.name || "This store";
  switch (s.reason) {
    case "closed":
      return `${name} is closed and not taking orders right now.`;
    case "closed_now":
      return `${name} is outside its opening hours right now.`;
    case "opens_later":
      return `${name} opens at ${clock(s.opensAt ?? s.earliest, v.timezone)}. Pick a time later today to pre-order (the earliest is ${clock(s.earliest, v.timezone)}).`;
    case "full":
      return `${name} has reached its order limit for today. Try again tomorrow.`;
    case "outside_hours":
      return when
        ? `${name} isn't open at ${clock(when, v.timezone)}. Pick a time inside its hours, or ASAP.`
        : `${name} closes before your order would be ready (about ${clock(s.earliest, v.timezone)}).`;
    case "too_soon":
      return s.opensAt
        ? `${name} opens at ${clock(s.opensAt, v.timezone)} and needs about ${formatMinutes(v.prep_minutes)} to prepare, so the earliest it can be ready is ${clock(s.earliest, v.timezone)}. Pick a later time.`
        : `${name} needs about ${formatMinutes(v.prep_minutes)} to prepare, so the earliest it can be ready is ${clock(s.earliest, v.timezone)}. Pick a later time or ASAP.`;
    case "no_delivery_here":
      return `${name} only delivers, and your location is outside its delivery area.`;
  }
}

// Sort key for the "Can't serve" list: the closest to serving first.
export const REASON_ORDER: Record<ServeReason, number> = {
  too_soon: 0,
  opens_later: 1,
  outside_hours: 2,
  full: 3,
  closed_now: 4,
  closed: 5,
  no_delivery_here: 6,
};

// "Pre-order · For 12:00 PM" / "For 12:00 PM" / "ASAP" (Step 21: orders placed while the
// store was outside its hours say so, for the vendor and the customer).
export function wantedText(requestedAt: string | null, timeZone: string, preorder = false): string {
  const text = requestedText(requestedAt, timeZone);
  return preorder && requestedAt ? `Pre-order · ${text}` : text;
}
