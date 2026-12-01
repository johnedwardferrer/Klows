// A store's country and time zone (Step 13): the choices, the defaults, and the one-line
// label "Philippines · Manila time". Pure (Intl only, no imports), so scripts can test it.
//
// Asia/Manila + PH are only the form's starting values for a new store (Klows launches in
// Imus). Nothing in business logic depends on them: every rule uses the store's own saved
// time zone (CLAUDE.md "Geographic scope").

export const DEFAULT_TIMEZONE = "Asia/Manila";
export const DEFAULT_COUNTRY = "PH";

// Region codes Intl knows that are not countries (or not ISO 3166-1 countries).
const NOT_COUNTRIES = new Set(["AC", "CP", "CQ", "DG", "EA", "EU", "EZ", "IC", "QO", "TA", "UN", "XA", "XB", "ZZ"]);

const regionNames = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
  } catch {
    return null;
  }
})();

export function countryName(code: string): string {
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

export type Country = { code: string; name: string };

let countriesCache: Country[] | null = null;

// Every country Intl has an English name for, A–Z by name. PH is always there.
export function countryOptions(): Country[] {
  if (countriesCache) return countriesCache;
  const list: Country[] = [];
  const A = 65;
  for (let i = 0; i < 26; i++) {
    for (let j = 0; j < 26; j++) {
      const code = String.fromCharCode(A + i, A + j);
      if (NOT_COUNTRIES.has(code)) continue;
      let name: string | undefined;
      try {
        name = regionNames?.of(code);
      } catch {
        name = undefined;
      }
      if (name && name !== code) list.push({ code, name });
    }
  }
  if (!list.some((c) => c.code === DEFAULT_COUNTRY)) list.push({ code: DEFAULT_COUNTRY, name: "Philippines" });
  countriesCache = list.sort((a, b) => a.name.localeCompare(b.name));
  return countriesCache;
}

export function isCountryOption(code: unknown): code is string {
  return typeof code === "string" && /^[A-Z]{2}$/.test(code) && countryOptions().some((c) => c.code === code);
}

let zonesCache: string[] | null = null;

// IANA time zones this browser knows (the database checks the name again). Asia/Manila is
// always there, even in an old browser without Intl.supportedValuesOf.
export function timeZoneOptions(): string[] {
  if (zonesCache) return zonesCache;
  let list: string[] = [];
  try {
    const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    list = intl.supportedValuesOf?.("timeZone") ?? [];
  } catch {
    list = [];
  }
  if (!list.includes(DEFAULT_TIMEZONE)) list = [...list, DEFAULT_TIMEZONE].sort();
  zonesCache = list;
  return zonesCache;
}

export function isTimeZoneOption(tz: unknown): tz is string {
  return typeof tz === "string" && timeZoneOptions().includes(tz);
}

// "Asia/Manila" -> "Manila time", "America/Argentina/Buenos_Aires" -> "Buenos Aires time".
export function timeZoneLabel(tz: string): string {
  const city = tz.split("/").at(-1)?.replace(/_/g, " ") || tz;
  return `${city} time`;
}

// "Philippines · Manila time"
export function placeLine(countryCode: string, tz: string): string {
  return `${countryName(countryCode)} · ${timeZoneLabel(tz)}`;
}

// The time zones a country uses ("US" -> America/New_York, ...), from Intl. Newer browsers
// have getTimeZones(), older ones the timeZones getter, some (Firefox) neither -> null.
export function countryTimeZones(code: string): string[] | null {
  try {
    const loc = new Intl.Locale(`und-${code}`) as Intl.Locale & {
      getTimeZones?: () => string[];
      timeZones?: string[];
    };
    const zones = loc.getTimeZones?.() ?? loc.timeZones;
    return Array.isArray(zones) ? zones : null;
  } catch {
    return null;
  }
}

// Starting values for a new store. Time zone: the phone's, when it is a valid option,
// otherwise Asia/Manila. Country: the Philippines, unless one of the phone's languages has a
// region whose country uses the phone's time zone (so English (US) on a phone set to
// Asia/Manila stays the Philippines, while en-US + America/New_York gives the US). If the
// browser can't tell which zones a country uses, it stays the Philippines.
export function phoneDefaults(
  phoneTimeZone: string | undefined,
  languages: readonly string[] | undefined,
): { timezone: string; country_code: string } {
  const validZone = phoneTimeZone && isTimeZoneOption(phoneTimeZone) ? phoneTimeZone : null;
  const timezone = validZone ?? DEFAULT_TIMEZONE;
  let country_code = DEFAULT_COUNTRY;
  if (validZone) {
    for (const lang of languages ?? []) {
      let region: string | undefined;
      try {
        region = new Intl.Locale(lang).region;
      } catch {
        region = undefined;
      }
      if (region && isCountryOption(region) && countryTimeZones(region)?.includes(validZone)) {
        country_code = region;
        break;
      }
    }
  }
  return { timezone, country_code };
}
