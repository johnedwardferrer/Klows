"use client";

import { Icon } from "@/components/icons";
import { useCustomerLocation } from "./location-provider";

// Shown while the default location is in use, or after a GPS problem. Its button asks
// for GPS from a tap, which works even when the automatic first-visit prompt was blocked.
export function LocationNote({ className = "" }: { className?: string }) {
  const { location, ready, gps, requestGps } = useCustomerLocation();
  if (!ready) return null;
  if (location.source !== "default" && gps.status !== "error") return null;

  const message =
    gps.status === "error"
      ? `${gps.message} Showing vendors near ${location.label}.`
      : `Showing vendors near ${location.label}. Share your location to see what's closest to you.`;

  return (
    <div
      role={gps.status === "error" ? "alert" : "status"}
      className={`flex flex-wrap items-center gap-2.5 rounded-[14px] px-3.5 py-3 text-[13.5px] leading-snug ${
        gps.status === "error" ? "bg-[#FFEBC2] text-[#6B4000]" : "bg-green-50 text-green-900"
      } ${className}`}
    >
      <Icon name="info" className="mt-px h-[18px] w-[18px] self-start" />
      <span className="min-w-0 flex-1 basis-48">{message}</span>
      <button
        type="button"
        onClick={requestGps}
        disabled={gps.status === "asking"}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-3.5 text-sm font-bold text-primary shadow-[inset_0_0_0_1.5px_var(--color-primary)] disabled:opacity-60"
      >
        <Icon name="nav" className="h-4 w-4" />
        {gps.status === "asking" ? "Finding you…" : "Use my location"}
      </button>
    </div>
  );
}
