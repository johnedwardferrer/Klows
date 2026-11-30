"use client";

import { Icon } from "@/components/icons";
import { canServe, clock, listFulfillment, reasonText, type Fulfillment } from "@/lib/serve-time";
import { vendorStatus, type Hours, type StoreVendor } from "@/lib/vendors";
import { WhenChip, useWhen } from "./when-provider";

// Storefront (Step 10): when this store can have the order ready for the customer's chosen
// time ("Ready by 6:45 PM"), or why it can't. Closed and full stores already explain
// themselves above, so this shows only while the store is taking orders.
export function StoreServe({ vendor, hours }: { vendor: StoreVendor; hours: Hours[] }) {
  const { when, now, ready, openPicker } = useWhen();
  if (!ready || vendorStatus(vendor) !== "open") return null;

  const main = listFulfillment(vendor);
  const serve = canServe(vendor, hours, when, main, now);
  const other: Fulfillment | null = main === "pickup" && vendor.offers_delivery ? "delivery" : null;
  const otherServe = other ? canServe(vendor, hours, when, other, now) : null;

  return (
    <div className="mt-4 grid gap-2.5" data-testid="store-serve">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-btn bg-primary-soft px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-primary-dark">Your time</div>
          {serve.ok ? (
            <div className="text-[15px] font-bold text-ink" data-testid="ready-by">
              Ready by {clock(serve.readyAt, vendor.timezone)}
              <span className="font-semibold text-muted"> · {main}</span>
              {otherServe?.ok && (
                <span className="block text-[13px] font-semibold text-muted">
                  Delivery by {clock(otherServe.readyAt, vendor.timezone)}
                </span>
              )}
            </div>
          ) : (
            <div className="text-[15px] font-bold text-ink">Can&apos;t serve at that time</div>
          )}
        </div>
        <WhenChip className="bg-surface!" />
      </div>
      {!serve.ok && (
        <div
          className="flex gap-2.5 rounded-btn bg-busy-soft px-3.5 py-3 text-[13.5px] leading-snug text-busy-ink"
          role="status"
          data-testid="serve-reason"
        >
          <Icon name="info" className="mt-px h-[18px] w-[18px] flex-none" />
          <span>
            {reasonText(serve, when, vendor)}{" "}
            <button type="button" onClick={openPicker} className="-my-3 inline-block py-3 font-semibold underline">
              Change time
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
