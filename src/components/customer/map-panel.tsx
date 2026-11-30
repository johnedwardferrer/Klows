"use client";

// Loaded only in the browser (next/dynamic with ssr: false), because Leaflet uses `window`.
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FoodArt } from "@/components/food-art";
import { Icon } from "@/components/icons";
import { toneFor } from "@/lib/categories";
import {
  STATUS_WHY,
  canOrder,
  vendorStatus,
  type NearbyVendor,
  type VendorStatus,
} from "@/lib/vendors";
import { LocationTag, useCustomerLocation } from "./location-provider";
import { StatusPill } from "./status-pill";
import { VendorMeta } from "./vendor-card";

type Props = {
  vendors: NearbyVendor[]; // already filtered by search / category / open now
  emojis: Map<string, string[]>;
  loading: boolean;
  picking: boolean;
  focusId: string | null;
  onPick: (lat: number, lng: number) => void;
  onStartPick: () => void;
  onCancelPick: () => void;
  onClearSearch: () => void;
};

const MARKER_CLASS: Record<VendorStatus, string> = {
  open: "",
  full: " mk--full",
  closed_now: " mk--off",
  closed: " mk--off",
};

const ME_TAG = { gps: "You (GPS)", pin: "Your pin", default: "Default location" } as const;

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const shadow1 = "shadow-[0_1px_2px_rgba(20,33,26,.06),0_2px_8px_rgba(20,33,26,.05)]";
const chipBase = `inline-flex min-h-[38px] max-w-full items-center gap-1.5 px-3 py-1.5 text-[12.5px] ${shadow1}`;
const mapChip = `${chipBase} rounded-full bg-white font-bold text-ink`;
const inkChip = `${chipBase} rounded-full bg-ink font-bold text-white`;
const warnChip = `${chipBase} flex-wrap rounded-[14px] bg-[#FFEBC2] font-semibold text-[#6B4000]`;
const mapBtn = `grid h-11 w-11 place-items-center rounded-xl bg-white text-ink ${shadow1}`;

// OpenStreetMap map with one marker per vendor (approximate position), the customer's
// location, a preview card for the tapped vendor, and "pick a spot" mode.
export default function MapPanel(props: Props) {
  const { vendors, emojis, loading, picking, focusId } = props;
  const { location, openSheet, requestGps, gps } = useCustomerLocation();

  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const meRef = useRef<L.Marker | null>(null);
  const firstCenter = useRef({ lat: location.lat, lng: location.lng });
  const lastCenter = useRef(`${location.lat},${location.lng}`);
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
      const emoji = emojis.get(v.id)?.[0] ?? "🍽️";
      const icon = L.divIcon({
        className: "mkwrap",
        iconSize: [40, 50],
        iconAnchor: [20, 50],
        html: `<div class="mk${MARKER_CLASS[status]}${selected === v.id ? " is-sel" : ""}"><span>${esc(emoji)}</span></div>`,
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
      m.setZIndexOffset(selected === v.id ? 1000 : status === "open" ? 100 : 0);
    }
    for (const [id, m] of markers.current) {
      if (!keep.has(id)) {
        m.remove();
        markers.current.delete(id);
      }
    }
  }, [vendors, emojis, selected]);

  // The customer's location; recenter when it changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const icon = L.divIcon({
      className: "mkwrap",
      iconSize: [22, 22],
      iconAnchor: [11, 11],
      html: `<div class="me me--${location.source}"></div><span class="me__tag">${ME_TAG[location.source]}</span>`,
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
    const key = `${location.lat},${location.lng}`;
    if (key !== lastCenter.current) {
      lastCenter.current = key;
      map.setView([location.lat, location.lng], Math.max(map.getZoom(), 14));
    }
  }, [location]);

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
    mapRef.current?.setView([location.lat, location.lng], 15);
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
            <span>Tap the map where you are</span>
            <button
              type="button"
              onClick={props.onCancelPick}
              className="ml-1 min-h-[30px] rounded-[9px] bg-[#E9ECE8] px-2.5 text-[12.5px] font-bold text-ink"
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
            No vendors match within 10 km.
            <button
              type="button"
              onClick={props.onClearSearch}
              className="min-h-[30px] rounded-[9px] bg-white px-2.5 text-[12.5px] font-bold text-ink"
            >
              Clear filters
            </button>
          </span>
        )}
      </div>

      {/* Side buttons (zoom +/- sit above them, top right) */}
      <div className="absolute top-[108px] right-2.5 z-[1100] grid gap-2">
        <button type="button" onClick={goToMe} aria-label="Go to my location" className={mapBtn}>
          <Icon name="target" className="h-[21px] w-[21px]" />
        </button>
        <button type="button" onClick={showAll} aria-label="Show all vendors" className={mapBtn}>
          <Icon name="fit" className="h-[21px] w-[21px]" />
        </button>
      </div>

      {/* Bottom: preview of the tapped vendor, or the legend */}
      <div className="absolute right-2.5 bottom-6 left-2.5 z-[1100]">
        {sel ? (
          <VendorPreview vendor={sel} emoji={emojis.get(sel.id)?.[0] ?? "🍽️"} onClose={() => setSelected(null)} />
        ) : (
          <div className={`inline-flex flex-wrap gap-x-3 gap-y-1 rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-ink-2 ${shadow1}`}>
            <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-green" />Open</span>
            <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-[#E08A00]" />Full for today</span>
            <span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-[#9AA59D]" />Closed</span>
            <span>
              {vendors.length} {vendors.length === 1 ? "vendor" : "vendors"}, positions approximate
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
  onClose,
}: {
  vendor: NearbyVendor;
  emoji: string;
  onClose: () => void;
}) {
  const status = vendorStatus(vendor);
  const ok = canOrder(vendor);
  return (
    <div className="animate-rise grid gap-2.5 rounded-[18px] bg-white p-3 shadow-[0_10px_30px_rgba(11,59,40,.18)]">
      <div className="flex items-start gap-3">
        <FoodArt emoji={emoji} tone={toneFor(vendor.id)} className="w-[58px]" />
        <div className="min-w-0 flex-1">
          <div className="text-[16.5px] leading-tight font-extrabold">{vendor.name}</div>
          <div className="mt-1 mb-1.5 flex flex-wrap gap-1.5">
            <StatusPill status={status} />
            {vendor.vendor_type && (
              <span className="rounded-full bg-[#E9ECE8] px-2.5 py-1 text-[12.5px] font-bold text-ink-2">
                {vendor.vendor_type}
              </span>
            )}
          </div>
          <VendorMeta vendor={vendor} />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close preview"
          className="-mt-2 -mr-2 grid h-11 w-11 flex-none place-items-center rounded-full"
        >
          <Icon name="x" />
        </button>
      </div>
      {!ok && <p className="text-[13.5px] text-ink-2">{STATUS_WHY[status]}</p>}
      <Link
        href={`/store/${vendor.id}`}
        className={`inline-flex min-h-11 w-full items-center justify-center rounded-xl px-3.5 text-sm font-bold ${
          ok ? "bg-accent text-ink" : "bg-white text-primary shadow-[inset_0_0_0_1.5px_var(--color-primary)]"
        }`}
      >
        {ok ? "Open store" : "View menu"}
      </Link>
    </div>
  );
}
