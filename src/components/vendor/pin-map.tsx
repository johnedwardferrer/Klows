"use client";

// Loaded only in the browser (next/dynamic with ssr: false), because Leaflet uses `window`.
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";

type Point = { lat: number; lng: number };

type Props = {
  value: Point | null; // the store's pin (null = not set yet)
  start: Point; // where the map opens when there is no pin
  focus: number; // bump to zoom in on the pin (e.g. after "Use my GPS")
  onChange: (p: Point) => void;
};

const PIN_ICON = L.divIcon({
  className: "mkwrap",
  iconSize: [40, 50],
  iconAnchor: [20, 50],
  html: '<div class="mk is-pin"><span>🏪</span></div>',
});

// OpenStreetMap with one draggable store pin. Tap the map to move the pin there.
export default function PinMap({ value, start, focus, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const pinRef = useRef<L.Marker | null>(null);
  const first = useRef({ value, start });
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  });
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!host.current) return;
    const { value: v, start: s } = first.current;
    const map = L.map(host.current, {
      zoomControl: false,
      center: v ? [v.lat, v.lng] : [s.lat, s.lng],
      zoom: v ? 17 : 15,
      minZoom: 3,
      maxZoom: 19,
    });
    L.control.zoom({ position: "topright" }).addTo(map);
    map.attributionControl.setPrefix(false);
    const layer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });
    let ok = false;
    let errors = 0;
    layer.on("tileload", () => {
      ok = true;
      setOffline(false);
    });
    layer.on("tileerror", () => {
      errors += 1;
      if (!ok && errors >= 4) setOffline(true);
    });
    layer.addTo(map);
    map.on("click", (e: L.LeafletMouseEvent) => change.current({ lat: e.latlng.lat, lng: e.latlng.lng }));
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      pinRef.current = null;
    };
  }, []);

  // The pin follows `value`; dragging it reports the new spot.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!value) {
      pinRef.current?.remove();
      pinRef.current = null;
      return;
    }
    if (!pinRef.current) {
      const pin = L.marker([value.lat, value.lng], {
        icon: PIN_ICON,
        draggable: true,
        title: "Your store",
        alt: "Your store",
      }).addTo(map);
      pin.on("dragend", () => {
        const p = pin.getLatLng();
        change.current({ lat: p.lat, lng: p.lng });
      });
      pinRef.current = pin;
    }
    pinRef.current.setLatLng([value.lat, value.lng]);
    map.panInside([value.lat, value.lng], { padding: [40, 60] });
  }, [value]);

  // "Use my GPS": zoom in on the new pin.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return;
    const p = pinRef.current?.getLatLng();
    if (p) map.setView(p, 17);
  }, [focus]);

  return (
    <div className="absolute inset-0">
      <div ref={host} className="klows-map absolute inset-0 z-0" data-testid="pin-map" />
      {offline && (
        <p
          role="status"
          className="absolute right-[62px] bottom-3 left-2.5 z-[1100] rounded-btn bg-busy-soft px-3 py-2 text-[12.5px] font-semibold text-busy-ink shadow-card"
        >
          The map background couldn&apos;t load. It needs internet. You can still use your GPS.
        </p>
      )}
    </div>
  );
}
