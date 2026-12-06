"use client";

import { Icon } from "@/components/icons";
import { canServe, clock, listFulfillment, reasonText, type Fulfillment } from "@/lib/serve-time";
import { vendorStatus, type Hours, type StoreVendor } from "@/lib/vendors";
import { WhenChip, useWhen } from "./when-provider";
import { NO_DELIVERY_HERE_TEXT, PICKUP_ONLY_TEXT, deliveryAreaText, deliveryHere } from "@/lib/delivery";
import { useDeliveryCheck } from "./use-delivery-check";

// Storefront (Step 10): when this store can have the order ready for the customer's chosen
// time ("Ready by 6:45 PM"), or why it can't. Closed and full stores already explain
// themselves above, so this shows only while the store is taking orders. Step 21: also for
// a store that is closed now but opens later today ("Opens at 10:00 AM. Pick a time…",
// then "Pre-order · Ready by 12:00 PM").
// Step 16: a store that only delivers, and not to the customer's location, can't serve.
export function StoreServe({ vendor, hours }: { vendor: StoreVendor; hours: Hours[] }) {
  const { when, now, ready, openPicker } = useWhen();
  const dc = useDeliveryCheck(vendor.id, vendor.offers_delivery);
  const status = vendorStatus(vendor);
  if (!ready || (status !== "open" && status !== "preorder")) return null;

  const v = { ...vendor, delivers_here: dc.state === "ready" ? dc.delivers : undefined };
  const main = listFulfillment(v);
  const serve = canServe(v, hours, when, main, now);
  const other: Fulfillment | null = main === "pickup" && v.offers_delivery ? "delivery" : null;
  const otherServe = other ? canServe(v, hours, when, other, now) : null;

  return (
    <div className="mt-4 grid gap-2.5" data-testid="store-serve">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-btn bg-primary-soft px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-primary-dark">Your time</div>
          {serve.ok ? (
            <div className="text-[15px] font-bold text-ink" data-testid="ready-by">
              {serve.preorder && "Pre-order · "}
              Ready by {clock(serve.readyAt, vendor.timezone)}
              <span className="font-semibold text-muted"> · {main}</span>
              {otherServe?.ok && (
                <span className="block text-[13px] font-semibold text-muted">
                  Delivery by {clock(otherServe.readyAt, vendor.timezone)}
                </span>
              )}
            </div>
          ) : serve.reason === "opens_later" ? (
            <div className="text-[15px] font-bold text-ink">Pre-order for later today</div>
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
              {serve.reason === "opens_later" ? "Pick a time" : "Change time"}
            </button>
          </span>
        </div>
      )}
    </div>
  );
}

// Storefront "Getting your order" (Step 16): "Delivers within 3 km", then whether that
// includes the customer's location ("Pickup only for your location").
export function StoreDeliveryNote({ vendor }: { vendor: StoreVendor }) {
  const dc = useDeliveryCheck(vendor.id, vendor.offers_delivery);
  if (!vendor.offers_delivery) return null;
  const here = dc.state === "ready" ? deliveryHere({ ...vendor, delivers_here: dc.delivers }) : null;
  return (
    <span className="block text-[13px] font-medium text-muted" data-testid="store-delivery">
      {deliveryAreaText(vendor.delivery_radius_km)}
      {here === "pickup_only" && <span className="block font-semibold text-busy-ink">{PICKUP_ONLY_TEXT}</span>}
      {here === "no_delivery_here" && <span className="block font-semibold text-busy-ink">{NO_DELIVERY_HERE_TEXT}</span>}
      {here === "delivers" && <span className="block">Delivers to your location</span>}
    </span>
  );
}
