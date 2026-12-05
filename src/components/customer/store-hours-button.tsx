"use client";

import { useState } from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { buttonClass } from "@/components/ui/button";
import { Icon } from "@/components/icons";
import { DAY_NAMES, hoursText, type Hours } from "@/lib/vendors";

// Storefront: the week's opening hours in a sheet, behind a button next to "See on map".
// Today's hours are already on the page ("Hours today"), so the full week stays out of the way.
export function StoreHoursButton({ hours, today, timeZone }: { hours: Hours[]; today: number; timeZone: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={buttonClass("neutral", "min-h-11 px-3.5 text-sm")}
      >
        <Icon name="clock" className="h-[19px] w-[19px]" />
        Opening hours
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Opening hours">
        <dl className="grid gap-1 text-[15px]" data-testid="store-hours">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <div
              key={d}
              className={`flex justify-between gap-3 rounded-btn px-3 py-2 ${d === today ? "bg-primary-soft font-bold" : ""}`}
            >
              <dt className={d === today ? "text-ink" : "text-muted"}>
                {DAY_NAMES[d]}
                {d === today && " (today)"}
              </dt>
              <dd className="text-right">{hoursText(hours.filter((h) => h.day_of_week === d))}</dd>
            </div>
          ))}
        </dl>
        {timeZone && <p className="mt-3 px-3 text-[12.5px] text-muted">Times are local to the store ({timeZone}).</p>}
      </BottomSheet>
    </>
  );
}
