"use client";

// Loaded only in the browser (next/dynamic with ssr: false), because Leaflet uses `window`.
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FoodArt } from "@/components/food-art";
import { Icon } from "@/components/icons";
import { buttonClass } from "@/components/ui/button";
import { toneFor } from "@/lib/categories";
import {
  STATUS_WHY,
  canAddToCart,
  vendorStatus,
  type NearbyVendor,
  type VendorStatus,
} from "@/lib/vendors";
import { LocationTag, useCustomerLocation } from "./location-provider";
import { Pill, StatusPill } from "@/components/ui/status-pill";
import { ServeReason, VendorMeta } from "./vendor-card";
import { HeartButton } from "./favorites-provider";
import type { Serve } from "@/lib/serve-time";

type Props = {
  vendors: NearbyVendor[]; // already filtered by search, category and the filter sheet
  // Per store: can it serve the chosen time? Stores that can't get a grey marker.
  serves?: Map<string, Serve>;
  when: Date | null;
  emojis: Map<string, string[]>;
  loading: boolean;
  radiusKm: number; // the circle around the customer (the distance filter)
  summary: string; // "5 vendors within 3 km"
  widerKm: number | null; // next bigger distance, suggested when nothing is found
  onWiden?: () => void;
  picking: boolean;
  // What the "pick a spot" prompt says (default "Tap the map where you are").
  pickPrompt?: string;
  focusId: string | null;
  onPick: (lat: number, lng: number) => void;
  onStartPick: () => void;
  onCancelPick: () => void;
  onClearSearch: () => void;
};

const MARKER_CLASS: Record<VendorStatus, string> = {
  open: "",
  preorder: "",
  full: " mk--full",
  closed_now: " mk--off",
  closed: " mk--off",
};

const ME_TAG = { gps: "You (GPS)", pin: "Your pin", default: "Default location" } as const;

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const chipBase = "inline-flex min-h-11 max-w-full items-center gap-1.5 px-3 py-1.5 text-[12.5px] shadow-card";
const mapChip = `${chipBase} rounded-full bg-surface font-bold text-ink`;
const inkChip = `${chipBase} rounded-full bg-ink font-bold text-white`;
const warnChip = `${chipBase} flex-wrap rounded-btn bg-busy-soft font-semibold text-busy-ink`;
const mapBtn = "grid h-11 w-11 place-items-center rounded-btn bg-surface text-ink shadow-card";

// OpenStreetMap map with one marker per vendor (approximate position), the customer's
// location (blue dot) inside the distance circle, a preview card for the tapped vendor,
// and "pick a spot" mode.
export default function MapPanel(props: Props) {
  const { vendors, emojis, loading, picking, focusId, radiusKm, serves, when } = props;
  const { location, openSheet, requestGps, gps } = useCustomerLocation();

  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const meRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const firstCenter = useRef({ lat: location.lat, lng: location.lng });
  const focused = useRef(false);
  // Latest props for Leaflet's event handlers (registered once).
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
  });

  const [selected, setSelected] = useState<string | null>(focusId);
  const [tiles, setTiles] = useState<"loading" | "ok" | "offline">("loading");

  // Create the map once.
  useEffect(() => {
    if (!host.current) return;
    const { lat, lng } = firstCenter.current;
    const map = L.map(host.current, {
      zoomControl: false,
      center: [lat, lng],
      zoom: 14,
      // Quarter steps, so "fit to the distance circle" fills the map; +/- still step by 1.
      zoomSnap: 0.25,
      minZoom: 3,
      maxZoom: 18,
    });
    L.control.zoom({ position: "topright" }).addTo(map);
    map.attributionControl.setPrefix(false);

    const layer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });
    let ok = false;
    let errors = 0;
    layer.on("tileload", () => {
      if (!ok) {
        ok = true;
        setTiles("ok");
      }
    });
    layer.on("tileerror", () => {
      errors += 1;
      if (!ok && errors >= 4) setTiles("offline");
    });
    layer.addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (live.current.picking) live.current.onPick(e.latlng.lat, e.latlng.lng);
      else setSelected(null);
    });

    mapRef.current = map;
    const markerMap = markers.current;
    return () => {
      map.remove();
      mapRef.current = null;
      markerMap.clear();
      meRef.current = null;
      circleRef.current = null;
    };
  }, []);

  // Pick mode: crosshair cursor, vendor markers can't be tapped.
  useEffect(() => {
    host.current?.classList.toggle("map-picking", picking);
  }, [picking]);

  // Vendor markers.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const keep = new Set<string>();
    for (const v of vendors) {
      keep.add(v.id);
      const status = vendorStatus(v);
      // Step 21: a pre-order store is grey unless it can serve the chosen time.
      const cant =
        (status === "open" && serves?.get(v.id)?.ok === false) ||
        (status === "preorder" && serves?.get(v.id)?.ok !== true);
      const emoji = emojis.get(v.id)?.[0] ?? "🍽️";
      const icon = L.divIcon({
        className: "mkwrap",
        iconSize: [40, 50],
        iconAnchor: [20, 50],
        html: `<div class="mk${cant ? " mk--off" : MARKER_CLASS[status]}${selected === v.id ? " is-sel" : ""}"><span>${esc(emoji)}</span></div>`,
      });
      let m = markers.current.get(v.id);
      if (!m) {
        m = L.marker([v.approx_lat, v.approx_lng], { icon, title: v.name, alt: v.name }).addTo(map);
        const id = v.id;
        m.on("click", () => setSelected(id));
        markers.current.set(v.id, m);
      }
      m.setLatLng([v.approx_lat, v.approx_lng]);
      m.setIcon(icon);
      m.setZIndexOffset(selected === v.id ? 1000 : (status === "open" || status === "preorder") && !cant ? 100 : 0);
    }
    for (const [id, m] of markers.current) {
      if (!keep.has(id)) {
        m.remove();
        markers.current.delete(id);
      }
    }
  }, [vendors, emojis, selected, serves]);

  // The customer's location (a blue dot; the tag says GPS, pin or default).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const icon = L.divIcon({
      className: "mkwrap",
      iconSize: [22, 22],
      iconAnchor: [11, 11],
      html: `<div class="me"></div><span class="me__tag">${ME_TAG[location.source]}</span>`,
    });
    if (!meRef.current) {
      meRef.current = L.marker([location.lat, location.lng], {
        icon,
        interactive: false,
        keyboard: false,
        zIndexOffset: -500,
      }).addTo(map);
    }
    meRef.current.setLatLng([location.lat, location.lng]).setIcon(icon);
  }, [location]);

  // The distance circle around the customer (colors in globals.css, .radius-circle).
  // When the location or the distance changes, fit the map to the circle, unless a
  // storefront's "See on map" asked to center on one vendor.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const center: L.LatLngTuple = [location.lat, location.lng];
    if (!circleRef.current) {
      circleRef.current = L.circle(center, {
        radius: radiusKm * 1000,
        className: "radius-circle",
        interactive: false,
      }).addTo(map);
    } else {
      circleRef.current.setLatLng(center).setRadius(radiusKm * 1000);
    }
    if (live.current.focusId && !focused.current) return;
    map.fitBounds(circleRef.current.getBounds(), { padding: [12, 12] });
  }, [location.lat, location.lng, radiusKm]);

  // "See on map" from a storefront: center on that vendor once it's loaded.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusId || focused.current) return;
    const v = vendors.find((x) => x.id === focusId);
    if (!v) return;
    focused.current = true;
    map.setView([v.approx_lat, v.approx_lng], 16);
  }, [focusId, vendors]);

  function showAll() {
    const map = mapRef.current;
    if (!map) return;
    const points: L.LatLngTuple[] = vendors.map((v) => [v.approx_lat, v.approx_lng]);
    points.push([location.lat, location.lng]);
    map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 16 });
  }

  function goToMe() {
    const map = mapRef.current;
    if (map && circleRef.current) map.fitBounds(circleRef.current.getBounds(), { padding: [12, 12] });
  }

  const sel = vendors.find((v) => v.id === selected);

  return (
    <div className="absolute inset-0 overflow-hidden">
      <div ref={host} className="klows-map absolute inset-0 z-0" />

      {/* Top: location / pick prompt / problems */}
      <div className="pointer-events-none absolute top-2.5 right-[62px] left-2.5 z-[1100] flex flex-col items-start gap-1.5 [&>*]:pointer-events-auto">
        {picking ? (
          <span className={inkChip}>
            <Icon name="pin" className="h-[15px] w-[15px]" />
            <span>{props.pickPrompt ?? "Tap the map where you are"}</span>
            <button
              type="button"
              onClick={props.onCancelPick}
              className="ml-1 min-h-11 rounded-[9px] bg-line px-2.5 text-[12.5px] font-bold text-ink"
            >
              Cancel
            </button>
          </span>
        ) : (
          <button type="button" onClick={openSheet} className={mapChip} aria-label={`Change location. Now using ${location.label}`}>
            <Icon name="pin" className="h-[15px] w-[15px]" />
            <span className="truncate">{location.label}</span>
            <LocationTag location={location} />
          </button>
        )}
        {!picking && (
          <span className="flex gap-1.5">
            <button
              type="button"
              onClick={requestGps}
              disabled={gps.status === "asking"}
              className={`${mapChip} disabled:opacity-60`}
            >
              <Icon name="nav" className="h-[15px] w-[15px]" />
              {gps.status === "asking" ? "Finding you…" : "Use my location"}
            </button>
            <button type="button" onClick={props.onStartPick} className={mapChip}>
              Pick a spot
            </button>
          </span>
        )}
        {gps.status === "error" && !picking && (
          <span className={warnChip} role="alert">
            {gps.message}
          </span>
        )}
        {tiles === "offline" && (
          <span className={warnChip} role="status">
            The map background couldn&apos;t load. It needs internet. Vendors are still shown.
          </span>
        )}
        {loading && (
          <span className={mapChip} role="status">
            Finding vendors near you…
          </span>
        )}
        {!loading && vendors.length === 0 && (
          <span className={warnChip} role="status">
            No vendors match within {radiusKm} km.
            {props.onWiden && props.widerKm && (
              <button
                type="button"
                onClick={props.onWiden}
                className="min-h-[30px] rounded-[9px] bg-surface px-2.5 text-[12.5px] font-bold text-ink"
              >
                Try {props.widerKm} km
              </button>
            )}
            <button
              type="button"
              onClick={props.onClearSearch}
              className="min-h-[30px] rounded-[9px] bg-surface px-2.5 text-[12.5px] font-bold text-ink"
            >
              Clear filters
            </button>
          </span>
        )}
      </div>

      {/* Side buttons (zoom +/- sit above them, top right) */}
      <div className="absolute top-[108px] right-2.5 z-[1100] grid gap-2">
        <button type="button" onClick={goToMe} aria-label="Show my area" className={mapBtn}>
          <Icon name="target" className="h-[21px] w-[21px]" />
        </button>
        <button type="button" onClick={showAll} aria-label="Show all vendors" className={mapBtn}>
          <Icon name="fit" className="h-[21px] w-[21px]" />
        </button>
      </div>

      {/* Bottom: preview of the tapped vendor, or the legend */}
      <div className="absolute right-2.5 bottom-6 left-2.5 z-[1100]">
        {sel ? (
          <VendorPreview
            vendor={sel}
            emoji={emojis.get(sel.id)?.[0] ?? "🍽️"}
            serve={serves?.get(sel.id)}
            when={when}
            onClose={() => setSelected(null)}
          />
        ) : (
          <div className="inline-flex flex-wrap gap-x-3 gap-y-1 rounded-btn bg-surface/95 px-3 py-2 text-xs font-semibold text-muted shadow-card">
            <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-open" />Open</span>
            <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-busy" />Full for today</span>
            <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-muted" />Closed or can&apos;t serve</span>
            <span className="basis-full font-bold text-ink">
              {loading ? `Finding vendors within ${radiusKm} km…` : props.summary}
              <span className="font-semibold text-muted"> (positions approximate)</span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function VendorPreview({
  vendor,
  emoji,
  serve,
  when,
  onClose,
}: {
  vendor: NearbyVendor;
  emoji: string;
  serve?: Serve;
  when: Date | null;
  onClose: () => void;
}) {
  const status = vendorStatus(vendor);
  const ok = canAddToCart(vendor);
  return (
    <div className="animate-rise grid gap-3 rounded-card bg-surface p-3.5 shadow-raised">
      <div className="flex items-start gap-3">
        <FoodArt emoji={emoji} tone={toneFor(vendor.id)} className="w-[58px]" />
        <div className="min-w-0 flex-1">
          <div className="text-[16.5px] leading-tight font-bold">{vendor.name}</div>
          <div className="mt-1 mb-1.5 flex flex-wrap gap-1.5">
            <StatusPill status={status} opensAt={vendor.opens_at} timeZone={vendor.timezone} />
            {vendor.vendor_type && (
              <Pill tone="neutral">{vendor.vendor_type}</Pill>
            )}
          </div>
          <VendorMeta vendor={vendor} serve={serve} />
          <ServeReason vendor={vendor} serve={serve} when={when} className="mt-1.5" />
        </div>
        <div className="-mt-2 -mr-2 flex flex-none flex-col items-center">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="grid h-11 w-11 flex-none place-items-center rounded-full"
          >
            <Icon name="x" />
          </button>
          <HeartButton vendorId={vendor.id} vendorName={vendor.name} />
        </div>
      </div>
      {(!ok || status === "preorder") && <p className="text-[13.5px] text-muted">{STATUS_WHY[status]}</p>}
      <Link
        href={`/store/${vendor.id}`}
        className={buttonClass(ok ? "primary" : "secondary", "min-h-11 w-full text-sm")}
      >
        {ok ? "Open store" : "View menu"}
      </Link>
    </div>
  );
}
