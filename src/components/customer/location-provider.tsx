"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Icon } from "@/components/icons";
import { DEFAULT_LOCATION } from "@/lib/config";
import {
  getSavedLocation,
  getServerSavedLocation,
  saveLocation,
  subscribe,
  type LocationSource,
} from "@/lib/location-store";
import { BottomSheet } from "./bottom-sheet";

export type CustomerLocation = {
  lat: number;
  lng: number;
  source: LocationSource;
  label: string; // what the chip says
  tag: string; // GPS / Pinned / Default
};

type GpsState = { status: "idle" | "asking" | "error"; message: string };

type LocationContextValue = {
  location: CustomerLocation;
  // false until the saved location has been read in the browser
  ready: boolean;
  gps: GpsState;
  requestGps: () => void;
  pinAt: (lat: number, lng: number) => void;
  chooseDefault: () => void;
  openSheet: () => void;
};

const LocationContext = createContext<LocationContextValue | null>(null);

export function useCustomerLocation(): LocationContextValue {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error("useCustomerLocation must be used inside <LocationProvider>");
  return ctx;
}

function describe(lat: number, lng: number, source: LocationSource): CustomerLocation {
  if (source === "gps") return { lat, lng, source, label: "Your current location", tag: "GPS" };
  if (source === "pin") return { lat, lng, source, label: "Pinned spot", tag: "Pinned" };
  return { lat, lng, source, label: DEFAULT_LOCATION.label, tag: "Default" };
}

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

function gpsErrorText(err: GeolocationPositionError | null): string {
  if (err?.code === 1)
    return "Location access is blocked. Allow location for this site in your browser settings, or pick a spot on the map.";
  if (err?.code === 3) return "Finding your location took too long. Try again outside or near a window.";
  return "Your location could not be found.";
}

// Holds the customer's location (GPS, a pinned spot, or the default) for all customer
// screens, asks for GPS once on the first visit, and shows the "Your location" sheet.
export function LocationProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const saved = useSyncExternalStore(subscribe, getSavedLocation, getServerSavedLocation);
  const ready = saved !== undefined;
  const [gps, setGps] = useState<GpsState>({ status: "idle", message: "" });
  const [sheetOpen, setSheetOpen] = useState(false);
  const autoAsked = useRef(false);

  const location = useMemo(
    () =>
      saved
        ? describe(saved.lat, saved.lng, saved.source)
        : describe(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lng, "default"),
    [saved],
  );

  const requestGps = useCallback((auto = false) => {
    const fail = (text: string) => {
      // After a failed first-visit prompt, remember the default so we don't ask on every visit.
      if (auto && !getSavedLocation()) {
        saveLocation({ lat: DEFAULT_LOCATION.lat, lng: DEFAULT_LOCATION.lng, source: "default" });
      }
      setGps({ status: "error", message: text });
    };
    if (typeof navigator === "undefined" || !navigator.geolocation || !window.isSecureContext) {
      fail("This browser can't share your location on this page (it needs HTTPS).");
      return;
    }
    setGps({ status: "asking", message: "" });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        saveLocation({
          lat: round5(pos.coords.latitude),
          lng: round5(pos.coords.longitude),
          source: "gps",
        });
        setGps({ status: "idle", message: "" });
        setSheetOpen(false);
      },
      (err) => fail(gpsErrorText(err)),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }, []);

  // First visit (nothing saved): ask for GPS once. This is what shows the phone's
  // location prompt. The "Use my location" button asks again from a tap.
  useEffect(() => {
    if (ready && saved === null && !autoAsked.current) {
      autoAsked.current = true;
      requestGps(true);
    }
  }, [ready, saved, requestGps]);

  const value = useMemo<LocationContextValue>(
    () => ({
      location,
      ready,
      gps,
      requestGps: () => requestGps(false),
      pinAt: (lat, lng) => {
        saveLocation({ lat: round5(lat), lng: round5(lng), source: "pin" });
        setGps({ status: "idle", message: "" });
      },
      chooseDefault: () => {
        saveLocation({ lat: DEFAULT_LOCATION.lat, lng: DEFAULT_LOCATION.lng, source: "default" });
        setGps({ status: "idle", message: "" });
        setSheetOpen(false);
      },
      openSheet: () => setSheetOpen(true),
    }),
    [location, ready, gps, requestGps],
  );

  return (
    <LocationContext.Provider value={value}>
      {children}
      <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Your location">
        <p className="text-[15px] text-ink-2">
          Klows shows vendors within 10 km of this spot. Now using:{" "}
          <b className="text-ink">{location.label}</b> <LocationTag location={location} />
        </p>
        {gps.status === "error" && (
          <p role="alert" className="mt-3 rounded-[14px] bg-[#FFEBC2] px-3.5 py-3 text-[13.5px] font-semibold text-[#6B4000]">
            {gps.message}
          </p>
        )}
        <div className="mt-4 grid gap-2.5">
          <button
            type="button"
            onClick={() => requestGps(false)}
            disabled={gps.status === "asking"}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-[14px] bg-accent px-5 font-bold text-ink active:scale-[.98] disabled:opacity-60"
          >
            <Icon name="nav" />
            {gps.status === "asking" ? "Finding your location…" : "Use my location"}
          </button>
          <button
            type="button"
            onClick={() => {
              setSheetOpen(false);
              router.push("/browse?view=map&pick=1");
            }}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-[14px] bg-white px-5 font-bold text-primary shadow-[inset_0_0_0_1.5px_var(--color-primary)] active:scale-[.98]"
          >
            <Icon name="pin" />
            Pick a spot on the map
          </button>
          <button
            type="button"
            onClick={value.chooseDefault}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-[14px] bg-[#E9ECE8] px-5 font-bold text-ink active:scale-[.98]"
          >
            Use default location
          </button>
        </div>
        <p className="mt-3 text-[12.5px] text-[#77847B]">
          Default: {DEFAULT_LOCATION.label}. Your location stays on this device.
        </p>
      </BottomSheet>
    </LocationContext.Provider>
  );
}

const TAG_STYLE: Record<LocationSource, string> = {
  gps: "bg-[#BFD9FF] text-[#0E3A7A]",
  pin: "bg-white text-ink shadow-[inset_0_0_0_1.5px_var(--color-ink)]",
  default: "bg-accent text-ink",
};

// Small "GPS" / "Pinned" / "Default" label, so it's always clear which location is used.
export function LocationTag({ location }: { location: CustomerLocation }) {
  return (
    <span
      className={`inline-block flex-none rounded-full px-[7px] py-0.5 align-middle text-[11px] leading-tight font-extrabold ${TAG_STYLE[location.source]}`}
    >
      {location.tag}
    </span>
  );
}

// Button showing the current location; opens the location sheet.
export function LocationChip({ variant = "light" }: { variant?: "light" | "dark" }) {
  const { location, ready, openSheet } = useCustomerLocation();
  return (
    <button
      type="button"
      onClick={openSheet}
      aria-label={`Change location. Now using ${location.label}`}
      className={`inline-flex min-h-11 max-w-full min-w-0 items-center gap-1.5 rounded-full py-1.5 pr-3 pl-2.5 text-[13.5px] font-semibold ${
        variant === "dark" ? "bg-white/15 text-white" : "bg-white text-ink shadow-[0_1px_2px_rgba(20,33,26,.06),0_2px_8px_rgba(20,33,26,.05)]"
      }`}
    >
      <Icon name="pin" className="h-4 w-4" />
      <span className="truncate">{ready ? location.label : "Finding location…"}</span>
      {ready && <LocationTag location={location} />}
    </button>
  );
}
