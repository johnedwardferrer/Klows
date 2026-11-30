// Display formatting. Every price on screen goes through formatPrice (CLAUDE.md
// "Geographic scope"), so a per-vendor currency can be added later in one place.

const pesoWhole = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const pesoCents = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// 1250 -> "₱1,250"; 12.5 -> "₱12.50". Postgres numeric may arrive as a string.
export function formatPrice(value: number | string): string {
  const n = Number(value) || 0;
  return Number.isInteger(n) ? pesoWhole.format(n) : pesoCents.format(n);
}

// 450 -> "450 m"; 1800 -> "1.8 km"; 12400 -> "12 km"
export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.max(100, Math.round(meters / 100) * 100)} m`;
  const km = meters / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

// 45 -> "45 min"; 90 -> "1 hr 30 min"
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} hr${m ? ` ${m} min` : ""}`;
}

// "13:30:00" or "13:30" -> "1:30 PM"; "10:00" -> "10 AM"
export function formatTime(value: string): string {
  const [hStr, mStr = "0"] = value.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  const suffix = h >= 12 && h < 24 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${suffix}` : `${h12} ${suffix}`;
}

// Order times are shown in the vendor's time zone, so the server and the phone print the
// same thing. "2:15 PM"
export function formatClock(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-PH", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

// "Mon, Nov 30, 2:15 PM"
export function formatDateTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-PH", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}
