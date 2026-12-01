"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { countryOptions, placeLine, timeZoneOptions } from "@/lib/place";

export type Place = { timezone: string; country_code: string };

const selectClass =
  "min-h-[50px] w-full min-w-0 rounded-btn border-[1.5px] border-line bg-bg px-3 text-base outline-none focus:border-primary focus:bg-surface focus:ring-4 focus:ring-primary-soft";

// "Philippines · Manila time" with a small "Change" link that opens the country and time
// zone pickers (setup page and Store tab).
export function PlaceLine({ value, onChange, error }: { value: Place; onChange: (p: Place) => void; error?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className="flex min-h-11 items-center gap-2">
        <span className="min-w-0 flex-1 text-[15px] font-semibold" data-testid="place-line">
          {placeLine(value.country_code, value.timezone)}
        </span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="-mr-2 min-h-11 flex-none px-2 text-[14px] font-semibold text-primary"
        >
          Change
        </button>
      </div>
      {error && <p className="text-[12.5px] font-semibold text-error-ink">{error}</p>}
      {open && <PlaceSheet value={value} onClose={() => setOpen(false)} onDone={(p) => {
            onChange(p);
            setOpen(false);
          }} />}
    </div>
  );
}

function PlaceSheet({ value, onClose, onDone }: { value: Place; onClose: () => void; onDone: (p: Place) => void }) {
  const [draft, setDraft] = useState(value);
  const countries = useMemo(() => countryOptions(), []);
  const zones = useMemo(() => {
    const list = timeZoneOptions();
    return list.includes(value.timezone) ? list : [value.timezone, ...list];
  }, [value.timezone]);

  return (
    <BottomSheet
      open
      onClose={onClose}
      title="Country and time zone"
      footer={
        <Button type="button" block onClick={() => onDone(draft)}>
          Done
        </Button>
      }
    >
      <div className="grid gap-4 pb-4">
        <div className="grid gap-1.5">
          <label htmlFor="place-country" className="text-[13.5px] font-semibold">
            Country
          </label>
          <select
            id="place-country"
            value={draft.country_code}
            onChange={(e) => setDraft({ ...draft, country_code: e.target.value })}
            className={selectClass}
          >
            {!countries.some((c) => c.code === draft.country_code) && (
              <option value={draft.country_code}>{draft.country_code}</option>
            )}
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="place-zone" className="text-[13.5px] font-semibold">
            Time zone
          </label>
          <select
            id="place-zone"
            value={draft.timezone}
            onChange={(e) => setDraft({ ...draft, timezone: e.target.value })}
            className={selectClass}
          >
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, " ")}
              </option>
            ))}
          </select>
          <p className="text-[12.5px] text-muted">
            Your opening hours and &quot;today&quot; follow this time zone.
          </p>
        </div>
      </div>
    </BottomSheet>
  );
}
