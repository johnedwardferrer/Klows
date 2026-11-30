import Link from "next/link";
import { Bilao } from "@/components/food-art";
import { Icon } from "@/components/icons";
import { TONE_CLASS, toneFor } from "@/lib/categories";
import { formatDistance, formatMinutes, formatPrice } from "@/lib/format";
import { vendorStatus, type NearbyVendor } from "@/lib/vendors";
import { StatusPill } from "./status-pill";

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

export function VendorMeta({ vendor }: { vendor: NearbyVendor }) {
  const delivery = vendor.offers_delivery
    ? `Delivery ${vendor.delivery_fee > 0 ? formatPrice(vendor.delivery_fee) : "free"}`
    : "Pickup only";
  return (
    <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] text-ink-2">
      <span className="inline-flex items-center gap-1.5">
        <Icon name="pin" className="h-[15px] w-[15px] text-[#77847B]" />
        {formatDistance(vendor.distance_m)}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Icon name="clock" className="h-[15px] w-[15px] text-[#77847B]" />
        {formatMinutes(vendor.prep_minutes)}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Icon
          name={vendor.offers_delivery ? "bike" : "store"}
          className="h-[15px] w-[15px] text-[#77847B]"
        />
        {delivery}
      </span>
    </div>
  );
}

// Store card: banner with status pill, name, tagline, distance / prep time / delivery.
export function VendorCard({
  vendor,
  emojis,
  className = "",
}: {
  vendor: NearbyVendor;
  emojis: string[];
  className?: string;
}) {
  const status = vendorStatus(vendor);
  return (
    <Link
      href={`/store/${vendor.id}`}
      className={`block overflow-hidden rounded-[20px] bg-white shadow-[0_1px_2px_rgba(20,33,26,.06),0_2px_8px_rgba(20,33,26,.05)] ${className}`}
    >
      <VendorBanner vendorId={vendor.id} emojis={emojis} dim={status !== "open"}>
        <span className="absolute top-3 left-3">
          <StatusPill status={status} />
        </span>
      </VendorBanner>
      <div className="px-3.5 pt-3 pb-3.5">
        <div className="text-[17px] leading-tight font-extrabold">{vendor.name}</div>
        {vendor.tagline && (
          <div className="mt-0.5 mb-2 line-clamp-2 text-[13.5px] text-ink-2">{vendor.tagline}</div>
        )}
        <VendorMeta vendor={vendor} />
      </div>
    </Link>
  );
}
