"use client";

import { Stepper } from "@/components/ui/stepper";
import { MAX_DELIVERY_KM, MIN_DELIVERY_KM, parseDeliveryKm, DEFAULT_DELIVERY_KM, vendorAreaLabel } from "@/lib/delivery";

// "I deliver within X km" (Step 16), on "Set up your store" and the Store tab, shown only
// when delivery is on. Customers farther away see "Pickup only for your location", and
// place_order() refuses delivery to them.
export function DeliveryRadiusField({
  value,
  onChange,
  error,
}: {
  value: string | number | undefined;
  onChange: (km: number) => void;
  error?: string;
}) {
  const km = parseDeliveryKm(value) ?? DEFAULT_DELIVERY_KM;
  return (
    <div data-testid="delivery-radius">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <div className="font-semibold">{vendorAreaLabel(km)}</div>
          <p className="text-[13px] text-muted">Customers farther away can still pick up.</p>
        </div>
        <Stepper value={km} min={MIN_DELIVERY_KM} max={MAX_DELIVERY_KM} onChange={onChange} label="delivery distance in km" />
      </div>
      {error && <p className="mt-1.5 text-[12.5px] font-semibold text-error-ink">{error}</p>}
    </div>
  );
}
