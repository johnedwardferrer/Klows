"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { useScrollLock } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { DEFAULT_LOCATION } from "@/lib/config";

type Point = { lat: number; lng: number };

const PinMap = dynamic(() => import("./pin-map"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-line text-sm font-semibold text-muted" role="status">
      Loading the map…
    </div>
  ),
});

function gpsError(err: GeolocationPositionError | null): string {
  if (err?.code === 1) return "Location access is blocked. Allow location for this site in your browser settings, or tap the map.";
  if (err?.code === 3) return "Finding your location took too long. Try again, or tap the map.";
  return "Your location could not be found. Tap the map instead.";
}

// Full-screen map for setting the store's spot (setup page and Store tab). Full screen, so
// a finger on the map never fights with scrolling a form. "Use this spot" hands the pin back.
export function PinPickerSheet({
  open,
  initial,
  onClose,
  onDone,
}: {
  open: boolean;
  initial: Point | null;
  onClose: () => void;
  onDone: (p: Point) => void;
}) {
  if (!open) return null;
  return <Picker initial={initial} onClose={onClose} onDone={onDone} />;
}

function Picker({ initial, onClose, onDone }: { initial: Point | null; onClose: () => void; onDone: (p: Point) => void }) {
  const [pin, setPin] = useState<Point | null>(initial);
  const [focus, setFocus] = useState(0);
  const [gps, setGps] = useState<{ asking: boolean; error: string }>({ asking: false, error: "" });
  useScrollLock(true);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  function useGps() {
    if (typeof navigator === "undefined" || !navigator.geolocation || !window.isSecureContext) {
      setGps({ asking: false, error: "This browser can't share your location on this page (it needs HTTPS). Tap the map instead." });
      return;
    }
    setGps({ asking: true, error: "" });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setFocus((n) => n + 1);
        setGps({ asking: false, error: "" });
      },
      (err) => setGps({ asking: false, error: gpsError(err) }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Your store's spot" className="fixed inset-0 z-[2000] flex flex-col bg-surface">
      <header className="flex min-h-[54px] flex-none items-center gap-1.5 border-b border-line px-2.5 py-1.5">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="grid h-11 w-11 flex-none place-items-center rounded-full active:bg-line"
        >
          <Icon name="x" />
        </button>
        <h2 className="min-w-0 flex-1 truncate text-lg font-bold">Your store&apos;s spot</h2>
      </header>

      <div className="relative min-h-0 flex-1">
        <PinMap value={pin} start={initial ?? DEFAULT_LOCATION} focus={focus} onChange={setPin} />
        <div className="pointer-events-none absolute top-2.5 right-[62px] left-2.5 z-[1100] flex flex-col items-start gap-1.5 [&>*]:pointer-events-auto">
          <span className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-[12.5px] font-bold text-white shadow-card">
            <Icon name="pin" className="h-[15px] w-[15px]" />
            {pin ? "Drag the pin or tap to move it" : "Tap the map where customers pick up"}
          </span>
          <button
            type="button"
            onClick={useGps}
            disabled={gps.asking}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-[12.5px] font-bold text-ink shadow-card disabled:opacity-60"
          >
            <Icon name="nav" className="h-[15px] w-[15px]" />
            {gps.asking ? "Finding you…" : "Use my GPS"}
          </button>
          {gps.error && (
            <span role="alert" className="rounded-btn bg-busy-soft px-3 py-2 text-[12.5px] font-semibold text-busy-ink shadow-card">
              {gps.error}
            </span>
          )}
        </div>
      </div>

      <div className="flex-none border-t border-line px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <p className="mb-2.5 text-[13px] text-muted">
          Customers see this spot on the map rounded to about 100 m. They see your exact pickup address only after you
          accept their order.
        </p>
        <Button type="button" block disabled={!pin} onClick={() => pin && onDone(pin)}>
          Use this spot
        </Button>
      </div>
    </div>
  );
}
