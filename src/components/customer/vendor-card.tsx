import Link from "next/link";
import { Bilao } from "@/components/food-art";
import { Icon } from "@/components/icons";
import { TONE_CLASS, toneFor } from "@/lib/categories";
import { formatDistance, formatMinutes, formatPrice } from "@/lib/format";
import { readyText, reasonShort, type Serve } from "@/lib/serve-time";
import { vendorStatus, type NearbyVendor } from "@/lib/vendors";
import { StatusPill } from "@/components/ui/status-pill";
import { RatingBadge } from "@/components/ui/stars";

// Banner with up to three of the vendor's food emojis on bilao trays (prototype .banner).
export function VendorBanner({
  vendorId,
  emojis,
  dim,
  className = "h-28",
  children,
}: {
  vendorId: string;
  emojis: string[];
  dim?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const [a = "🍽️", b = a, c = b] = emojis;
  return (
    <div
      className={`relative overflow-hidden ${TONE_CLASS[toneFor(vendorId)]} ${dim ? "[&_.bilao]:opacity-75 [&_.bilao]:grayscale-[.8]" : ""} ${className}`}
    >
      <Bilao emoji={c} className="absolute -top-[18px] -right-[14px] w-16" />
      <Bilao emoji={b} className="absolute top-12 right-[118px] w-[84px]" />
      <Bilao emoji={a} className="absolute top-3.5 right-[18px] w-[118px]" />
      {children}
    </div>
  );
}

// `serve` (Step 10): "Ready by 6:45 PM" when the store can serve the customer's chosen time;
// otherwise the prep time. Step 11: stars ("★ 4.6 (23)") or "New" first.
export function VendorMeta({ vendor, serve }: { vendor: NearbyVendor; serve?: Serve }) {
  const delivery = vendor.offers_delivery
    ? `Delivery ${vendor.delivery_fee > 0 ? formatPrice(vendor.delivery_fee) : "free"}`
    : "Pickup only";
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[13px] text-ink">
      <RatingBadge rating={vendor} />
      <span className="inline-flex items-center gap-1.5">
        <Icon name="pin" className="h-[15px] w-[15px] text-muted" />
        {formatDistance(vendor.distance_m)}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Icon name="clock" className="h-[15px] w-[15px] text-muted" />
        {serve?.ok ? (
          <span className="font-semibold" data-testid="ready-by">
            {readyText(serve.readyAt, vendor.timezone)}
          </span>
        ) : (
          formatMinutes(vendor.prep_minutes)
        )}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Icon
          name={vendor.offers_delivery ? "bike" : "store"}
          className="h-[15px] w-[15px] text-muted"
        />
        {delivery}
      </span>
    </div>
  );
}

// Why a store that is open can't serve the chosen time ("Too soon · earliest 6:45 PM").
// Closed and full stores already say so in their status pill.
export function ServeReason({
  vendor,
  serve,
  when,
  className = "",
}: {
  vendor: NearbyVendor;
  serve?: Serve;
  when: Date | null;
  className?: string;
}) {
  if (!serve || serve.ok || vendorStatus(vendor) !== "open") return null;
  return (
    <p className={`flex items-center gap-1.5 text-[13px] font-semibold text-busy-ink ${className}`} data-testid="serve-reason">
      <Icon name="info" className="h-[15px] w-[15px] flex-none" />
      {reasonShort(serve, when, vendor.timezone)}
    </p>
  );
}

// Store card: banner with status pill, name, tagline, distance / ready time / delivery,
// and why it can't serve the chosen time.
export function VendorCard({
  vendor,
  emojis,
  serve,
  when = null,
  className = "",
}: {
  vendor: NearbyVendor;
  emojis: string[];
  serve?: Serve;
  when?: Date | null;
  className?: string;
}) {
  const status = vendorStatus(vendor);
  return (
    <Link
      href={`/store/${vendor.id}`}
      className={`block overflow-hidden rounded-card bg-surface shadow-card ${className}`}
    >
      <VendorBanner vendorId={vendor.id} emojis={emojis} dim={status !== "open" || serve?.ok === false}>
        <span className="absolute top-3 left-3">
          <StatusPill status={status} />
        </span>
      </VendorBanner>
      <div className="px-4 pt-3.5 pb-4">
        <div className="text-[17px] leading-tight font-bold">{vendor.name}</div>
        {vendor.tagline && (
          <div className="mt-1 mb-2.5 line-clamp-2 text-[13.5px] text-muted">{vendor.tagline}</div>
        )}
        <VendorMeta vendor={vendor} serve={serve} />
        <ServeReason vendor={vendor} serve={serve} when={when} className="mt-2" />
      </div>
    </Link>
  );
}
