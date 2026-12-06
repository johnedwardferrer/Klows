import Link from "next/link";
import { Bilao } from "@/components/food-art";
import { Icon } from "@/components/icons";
import { TONE_CLASS, toneFor } from "@/lib/categories";
import { formatDistance, formatMinutes, formatPrice } from "@/lib/format";
import { readyText, reasonShort, type Serve } from "@/lib/serve-time";
import { vendorStatus, type NearbyVendor } from "@/lib/vendors";
import { DemoTag, StatusPill } from "@/components/ui/status-pill";
import { RatingBadge } from "@/components/ui/stars";
import { NO_DELIVERY_HERE_TEXT, PICKUP_ONLY_TEXT, deliveryHere } from "@/lib/delivery";
import { HeartButton } from "./favorites-provider";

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
// Step 16: "Pickup only for your location" when it delivers, but not to the customer.
export function VendorMeta({ vendor, serve }: { vendor: NearbyVendor; serve?: Serve }) {
  const here = deliveryHere(vendor);
  const delivery =
    here === "pickup_only"
      ? PICKUP_ONLY_TEXT
      : here === "no_delivery_here"
        ? NO_DELIVERY_HERE_TEXT
        : vendor.offers_delivery
          ? `Delivery ${vendor.delivery_fee > 0 ? formatPrice(vendor.delivery_fee) : "free"}`
          : "Pickup only";
  const bike = vendor.offers_delivery && (here === null || here === "delivers");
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
            {serve.preorder ? "Pre-order · " : ""}
            {readyText(serve.readyAt, vendor.timezone)}
          </span>
        ) : (
          formatMinutes(vendor.prep_minutes)
        )}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Icon
          name={bike ? "bike" : "store"}
          className="h-[15px] w-[15px] text-muted"
        />
        <span data-testid="delivery-here" className={here === "pickup_only" || here === "no_delivery_here" ? "font-semibold" : ""}>
          {delivery}
        </span>
      </span>
    </div>
  );
}

// Why a store that is open (or, Step 21, taking pre-orders) can't serve the chosen time
// ("Too soon · earliest 6:45 PM", "Pick a time to pre-order"). Closed and full stores
// already say so in their status pill.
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
  const status = vendorStatus(vendor);
  if (!serve || serve.ok || (status !== "open" && status !== "preorder")) return null;
  return (
    <p className={`flex items-center gap-1.5 text-[13px] font-semibold text-busy-ink ${className}`} data-testid="serve-reason">
      <Icon name="info" className="h-[15px] w-[15px] flex-none" />
      {reasonShort(serve, when, vendor.timezone)}
    </p>
  );
}

// Store card: banner with status pill, name, tagline, distance / ready time / delivery,
// and why it can't serve the chosen time. Step 16: the heart (favorites) on the banner; it
// sits next to the link, not inside it (no button inside a link).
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
    <div className={`relative ${className}`} data-testid="vendor-card">
    <Link
      href={`/store/${vendor.id}`}
      className="block h-full overflow-hidden rounded-card bg-surface shadow-card transition-shadow hover:shadow-raised"
    >
      <VendorBanner
        vendorId={vendor.id}
        emojis={emojis}
        dim={(status !== "open" && !(status === "preorder" && serve?.ok)) || serve?.ok === false}
      >
        <span className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          <StatusPill status={status} opensAt={vendor.opens_at} timeZone={vendor.timezone} />
          {vendor.is_demo && <DemoTag />}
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
    <HeartButton vendorId={vendor.id} vendorName={vendor.name} onImage className="absolute top-2 right-2" />
    </div>
  );
}
