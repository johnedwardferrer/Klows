"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionBar } from "@/components/customer/action-bar";
import { useCart } from "@/components/customer/cart-provider";
import { CheckNotes } from "@/components/customer/cart-check-notes";
import { BudgetNote } from "@/components/customer/budget-bits";
import { EmptyState } from "@/components/ui/empty-state";
import { TopBar } from "@/components/ui/top-bar";
import { useCartCheck } from "@/components/customer/use-cart-check";
import { useDeliveryCheck } from "@/components/customer/use-delivery-check";
import { LocationTag, useCustomerLocation } from "@/components/customer/location-provider";
import { isDeliverySpot } from "@/lib/delivery";
import { useWhen } from "@/components/customer/when-provider";
import { Icon } from "@/components/icons";
import { Button, buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ItemLines } from "@/components/ui/order-parts";
import { TextAreaField } from "@/components/ui/text-field";
import { cartSubtotal, orderItems, orderTotal } from "@/lib/cart";
import { formatMinutes, formatPrice } from "@/lib/format";
import { paymentText, placeOrderMessage, type Fulfillment } from "@/lib/orders";
import { canServe, clock, reasonText, whenLabel } from "@/lib/serve-time";
import { vendorStatus } from "@/lib/vendors";
import { placeOrder } from "./actions";

type Profile = { full_name: string | null; phone: string | null; address: string | null };

const card = "rounded-card bg-surface p-4 shadow-card";

export function CheckoutClient({ storeId, profile }: { storeId: string | null; profile: Profile }) {
  const router = useRouter();
  const { ready, carts, cartFor, clear } = useCart();
  // The store being checked out; with no ?store= (an old link) the only store in the cart.
  const cart = storeId ? cartFor(storeId) : carts.length === 1 ? carts[0] : null;
  const subtotal = cartSubtotal(cart);
  const check = useCartCheck(cart);
  const delivery = useDeliveryCheck(cart?.vendorId ?? null, check.state === "ready" && Boolean(check.vendor?.offers_delivery));
  const { when, now, lapsed, openPicker } = useWhen();
  const { location, ready: locationReady, gps, requestGps, openSheet } = useCustomerLocation();

  const [choice, setChoice] = useState<Fulfillment | null>(null);
  const [address, setAddress] = useState(profile.address ?? "");
  const [note, setNote] = useState("");
  const [addressError, setAddressError] = useState("");
  const [serverError, setServerError] = useState("");
  const [sending, setSending] = useState(false);
  const [placedId, setPlacedId] = useState<number | null>(null);

  if (placedId) {
    return (
      <main aria-busy="true">
        <TopBar title="Checkout" />
        <p className="px-4 pt-10 text-center text-muted" role="status">
          Order placed. Opening order #{placedId}…
        </p>
      </main>
    );
  }

  if (!ready) {
    return (
      <main aria-busy="true">
        <TopBar title="Checkout" fallback="/cart" />
        <div className="grid grid-cols-1 gap-4 px-4 pt-4">
          <div className="h-[150px] animate-pulse rounded-card bg-surface shadow-card" />
          <div className="h-[150px] animate-pulse rounded-card bg-surface shadow-card" />
          <p className="text-center text-sm text-muted">Loading checkout…</p>
        </div>
      </main>
    );
  }

  if (!cart && carts.length > 0) {
    // The store's food was ordered or removed meanwhile, or no store was picked.
    return (
      <main>
        <TopBar title="Checkout" fallback="/cart" />
        <EmptyState
          emoji="🛍️"
          tone="yellow"
          title="Choose a store to check out"
          actions={
            <Link href="/cart" className={buttonClass()}>
              Go to cart
            </Link>
          }
        >
          Your cart has food from {carts.length === 1 ? "another store" : `${carts.length} stores`}. Each store is a separate order.
        </EmptyState>
      </main>
    );
  }

  if (!cart) {
    return (
      <main>
        <TopBar title="Checkout" fallback="/cart" />
        <EmptyState
          emoji="🛍️"
          tone="yellow"
          title="Your cart is empty"
          actions={
            <Link href="/browse" className={buttonClass()}>
              Browse food
            </Link>
          }
        >
          Add some food before you check out.
        </EmptyState>
      </main>
    );
  }

  const vendor = check.state === "ready" ? check.vendor : null;
  const offersPickup = vendor?.offers_pickup ?? true;
  // Step 16: delivery needs a real spot (GPS or a pin, never the default location) inside
  // the store's delivery area. With a real spot outside the area, Delivery is off.
  const realSpot = locationReady && isDeliverySpot(location.source);
  const outsideArea = realSpot && delivery.state === "ready" && !delivery.delivers;
  const offersDelivery = (vendor?.offers_delivery ?? false) && !outsideArea;
  // The customer's choice, or the first option this store offers.
  const fulfillment: Fulfillment =
    choice === "delivery" && offersDelivery
      ? "delivery"
      : choice === "pickup" && offersPickup
        ? "pickup"
        : offersPickup
          ? "pickup"
          : "delivery";
  const fee = fulfillment === "delivery" && vendor ? vendor.delivery_fee : 0;
  const total = orderTotal(subtotal, fee);
  // Can the store have it ready by the chosen time (ASAP or later today)? place_order()
  // checks this again.
  const serve = vendor && check.state === "ready" ? canServe(vendor, check.hours, when, fulfillment, now) : null;
  // Step 21: a store taking pre-orders counts here too (it needs a time later today).
  const storeStatus = vendor ? vendorStatus(vendor) : null;
  const storeOpen = storeStatus === "open" || storeStatus === "preorder";
  // Delivery: wait for a real spot and the area check (place_order() checks both again).
  const spotMissing =
    fulfillment === "delivery" && (!realSpot || delivery.state !== "ready" || !delivery.delivers);
  const blocked =
    check.state !== "ready" ||
    !vendor ||
    check.problems.messages.length > 0 ||
    (serve !== null && !serve.ok) ||
    spotMissing;
  const place = vendor ? [vendor.area, vendor.city].filter(Boolean).join(", ") : "";

  async function submit() {
    if (!cart || !vendor || sending) return;
    setServerError("");
    if (fulfillment === "delivery" && !address.trim()) {
      setAddressError("Enter the address where the vendor should deliver your order.");
      document.getElementById("address")?.focus();
      return;
    }
    setAddressError("");
    setSending(true);
    let result: Awaited<ReturnType<typeof placeOrder>>;
    try {
      result = await placeOrder({
        vendorId: cart.vendorId,
        fulfillment,
        items: orderItems(cart),
        deliveryAddress: address,
        note,
        readyAt: when ? when.toISOString() : null,
        deliverySpot:
          fulfillment === "delivery" ? { lat: location.lat, lng: location.lng, source: location.source } : null,
      });
    } catch (err) {
      console.error("Placing the order failed:", err);
      result = { ok: false, code: "NETWORK" };
    }
    if (result.ok) {
      setPlacedId(result.orderId);
      router.replace(`/orders/${result.orderId}?placed=1`);
      // Only this store's food: other stores' food stays in the cart for their own orders.
      clear(cart.vendorId);
      return;
    }
    setSending(false);
    setServerError(
      placeOrderMessage(result.code, {
        vendorName: vendor.name,
        minOrder: vendor.min_order,
        subtotal,
        when: when ? clock(when, vendor.timezone) : null,
        option: result.option,
      }),
    );
    // Show the store's current state (closed, full, items gone) and mark the cart.
    if (check.state === "ready") check.recheck();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <main className="pb-[120px]">
      <TopBar title="Checkout" fallback="/cart" />

      <div className="grid grid-cols-1 gap-4 px-4 pt-4">
        {serverError ? (
          <div className="grid gap-2">
            <Notice tone="error">{serverError}</Notice>
            <Link href="/cart" className="text-sm font-semibold text-primary">
              Back to cart
            </Link>
          </div>
        ) : (
          <CheckNotes check={check} vendorId={cart.vendorId} preorderNote={false} />
        )}

        <section className={card}>
          <h2 className="mb-3 text-[17px] font-bold">How do you want to get your order?</h2>
          <fieldset className="grid gap-2.5">
            <legend className="sr-only">Pickup or delivery</legend>
            <Option
              value="pickup"
              checked={fulfillment === "pickup"}
              disabled={!offersPickup}
              onChange={() => setChoice("pickup")}
              title="Pickup"
              price="Free"
            >
              {offersPickup
                ? `Collect it from the vendor${place ? ` in ${place}` : ""}. The exact address is shown after they accept.`
                : "This vendor doesn't offer pickup."}
            </Option>
            <Option
              value="delivery"
              checked={fulfillment === "delivery"}
              disabled={!offersDelivery}
              onChange={() => setChoice("delivery")}
              title="Seller delivery"
              price={offersDelivery && vendor ? (vendor.delivery_fee > 0 ? formatPrice(vendor.delivery_fee) : "Free") : ""}
            >
              {outsideArea && vendor
                ? `Doesn't deliver to your location (it delivers within ${vendor.delivery_radius_km} km).`
                : offersDelivery
                  ? "The vendor brings it to your address."
                  : "This vendor doesn't deliver."}
            </Option>
          </fieldset>

          {outsideArea && (
            <p className="mt-2.5 text-[13.5px] text-muted" data-testid="outside-area">
              {offersPickup
                ? "Pickup only for your location."
                : "This store only delivers, and your location is outside its delivery area."}{" "}
              <button type="button" onClick={openSheet} className="-my-3 inline-block py-3 font-semibold text-primary">
                Change location
              </button>
            </p>
          )}

          {fulfillment === "delivery" && vendor?.offers_delivery && !outsideArea && (
            <DeliverySpot
              realSpot={realSpot}
              checking={realSpot && delivery.state !== "ready"}
              failed={delivery.state === "error" ? delivery.retry : null}
              label={location.label}
              tag={<LocationTag location={location} />}
              gpsAsking={gps.status === "asking"}
              gpsError={gps.status === "error" ? gps.message : ""}
              onGps={requestGps}
              onMap={() => router.push("/browse?view=map&pick=1&back=checkout")}
              onChange={openSheet}
            />
          )}

          {fulfillment === "delivery" && (
            <div className="mt-4">
              <TextAreaField
                label="Delivery address"
                name="address"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  if (addressError) setAddressError("");
                }}
                maxLength={500}
                autoComplete="street-address"
                placeholder="House number, street, area, landmark"
                required
                error={addressError}
                hint="Shared with the vendor only after they accept your order."
              />
            </div>
          )}
        </section>

        <section className={card} data-testid="checkout-when">
          <h2 className="mb-3 text-[17px] font-bold">When do you want it?</h2>
          <div className="flex items-center gap-3 rounded-btn bg-bg px-3.5 py-3">
            <Icon name="clock" className="h-5 w-5 flex-none text-primary" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{whenLabel(when)}</div>
              <div className="text-[13.5px] text-muted" data-testid="checkout-ready">
                {!vendor || !serve
                  ? "Checking the store's time…"
                  : serve.ok
                    ? `${serve.preorder ? "Pre-order: ready" : "Ready"} by ${clock(serve.readyAt, vendor.timezone)} for ${fulfillment}.`
                    : serve.reason === "opens_later"
                      ? "Pick a time later today to pre-order."
                      : storeOpen
                      ? "The store can't serve this time."
                      : "The store isn't taking orders right now."}
              </div>
            </div>
            <button
              type="button"
              onClick={openPicker}
              className="-mr-1.5 min-h-11 flex-none rounded-btn px-2 text-sm font-semibold text-primary"
            >
              Change
            </button>
          </div>
          {lapsed && !when && (
            <div className="mt-3" data-testid="when-lapsed">
              <Notice tone="info">
                The time you picked ({clock(lapsed)}) has passed, so your order is set to ASAP. Tap Change to
                pick another time.
              </Notice>
            </div>
          )}
          {vendor && serve && !serve.ok && storeOpen && (
            <div className="mt-3">
              <Notice tone={serve.reason === "opens_later" ? "info" : "error"}>{reasonText(serve, when, vendor)}</Notice>
            </div>
          )}
          {vendor && serve?.ok && serve.preorder && serve.opensAt && (
            <div className="mt-3" data-testid="checkout-preorder">
              <Notice tone="info">
                This is a pre-order. {vendor.name} opens at {clock(serve.opensAt, vendor.timezone)} and will confirm
                your order then.
              </Notice>
            </div>
          )}
        </section>

        <section className={card}>
          <h2 className="mb-3 text-[17px] font-bold">Payment</h2>
          <div className="flex gap-3 rounded-btn bg-bg px-3.5 py-3">
            <Icon name="wallet" className="mt-0.5 h-5 w-5 text-primary" />
            <div>
              <div className="font-semibold">{paymentText(fulfillment)}</div>
              <div className="text-[13.5px] text-muted">
                Pay the vendor {formatPrice(total)} in cash when you get your order.
              </div>
            </div>
          </div>
        </section>

        <section className={card}>
          <h2 className="mb-3 text-[17px] font-bold">Your details</h2>
          <dl className="grid gap-1.5 text-[15px]">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Name</dt>
              <dd className="text-right font-semibold">{profile.full_name || "Not set"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Mobile number</dt>
              <dd className="text-right font-semibold">{profile.phone || "Not set"}</dd>
            </div>
          </dl>
          <p className="mt-2.5 text-[12.5px] text-muted">
            The vendor sees your name now, and your mobile number after accepting the order.
          </p>
        </section>

        <section className={card}>
          <TextAreaField
            label="Note to the vendor (optional)"
            name="note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="For example: less spicy, or call when you're at the gate"
          />
        </section>

        <section className={card}>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="flex-none text-[17px] font-bold">Order summary</h2>
            <span className="min-w-0 truncate text-[13px] text-muted">{cart.vendorName}</span>
          </div>
          <ItemLines items={cart.items} />
          <dl className="mt-3 grid gap-1.5 border-t border-line pt-3 text-[15px] tabular-nums">
            <div className="flex justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd>{formatPrice(subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">{fulfillment === "delivery" ? "Delivery fee" : "Pickup"}</dt>
              <dd>{fee > 0 ? formatPrice(fee) : "Free"}</dd>
            </div>
            <div className="flex justify-between text-lg font-bold">
              <dt>Total</dt>
              <dd>{formatPrice(total)}</dd>
            </div>
          </dl>
          <BudgetNote amount={total} className="mt-2" />
          {vendor && (
            <p className="mt-2.5 text-[12.5px] text-muted">
              The vendor needs about {formatMinutes(vendor.prep_minutes)} after accepting your order.
            </p>
          )}
        </section>
      </div>

      <ActionBar>
        <Button block disabled={blocked || sending} onClick={submit} className="justify-between! px-4">
          {sending ? "Placing order…" : "Place order"}
          <span>{formatPrice(total)}</span>
        </Button>
      </ActionBar>
    </main>
  );
}

function Option({
  value,
  checked,
  disabled,
  onChange,
  title,
  price,
  children,
}: {
  value: Fulfillment;
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
  title: string;
  price: string;
  children: React.ReactNode;
}) {
  return (
    <label
      className={`flex min-h-[60px] cursor-pointer items-start gap-3 rounded-btn border-[1.5px] px-3.5 py-3 ${
        checked ? "border-primary bg-primary-soft" : "border-line bg-surface"
      } ${disabled ? "cursor-not-allowed opacity-55" : ""}`}
    >
      <input
        type="radio"
        name="fulfillment"
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="mt-1 h-5 w-5 flex-none accent-primary"
      />
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{title}</span>
        <span className="block text-[13.5px] text-muted">{children}</span>
      </span>
      {price && <span className="font-bold">{price}</span>}
    </label>
  );
}

// Where the delivery goes (Step 16). The default location is never a delivery spot, so
// with it the customer sets one first: GPS, or a pin on the map (the same map picker as
// the location chip; it comes back here after the pin is set).
function DeliverySpot({
  realSpot,
  checking,
  failed,
  label,
  tag,
  gpsAsking,
  gpsError,
  onGps,
  onMap,
  onChange,
}: {
  realSpot: boolean;
  checking: boolean;
  failed: (() => void) | null;
  label: string;
  tag: React.ReactNode;
  gpsAsking: boolean;
  gpsError: string;
  onGps: () => void;
  onMap: () => void;
  onChange: () => void;
}) {
  if (!realSpot) {
    return (
      <div className="mt-4 rounded-btn bg-primary-soft p-3.5" data-testid="set-spot">
        <div className="font-bold">Set your delivery spot</div>
        <p className="mt-0.5 text-[13.5px] text-muted">
          The vendor needs to know where to bring your order. Use your GPS or pick the spot on the map.
        </p>
        {gpsError && (
          <p role="alert" className="mt-2.5 rounded-btn bg-busy-soft px-3 py-2.5 text-[13px] font-semibold text-busy-ink">
            {gpsError}
          </p>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button type="button" onClick={onGps} disabled={gpsAsking} className={buttonClass("primary", "min-h-11 px-2 text-sm")}>
            <Icon name="nav" className="h-[18px] w-[18px]" />
            {gpsAsking ? "Finding you…" : "Use my GPS"}
          </button>
          <button type="button" onClick={onMap} className={buttonClass("secondary", "min-h-11 px-2 text-sm")}>
            <Icon name="pin" className="h-[18px] w-[18px]" />
            Pick on map
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-4 flex items-center gap-3 rounded-btn bg-bg px-3.5 py-3" data-testid="delivery-spot">
      <Icon name="pin" className="h-5 w-5 flex-none text-primary" />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-muted">Delivering to</div>
        <div className="flex min-w-0 items-center gap-1.5 font-semibold">
          <span className="truncate">{label}</span>
          {tag}
        </div>
        {checking && !failed && <div className="text-[13px] text-muted">Checking the delivery area…</div>}
        {failed && (
          <div role="alert" className="text-[13px] font-semibold text-error-ink">
            Couldn&apos;t check the delivery area.{" "}
            <button type="button" onClick={failed} className="-my-3 inline-block py-3 underline">
              Try again
            </button>
          </div>
        )}
      </div>
      <button type="button" onClick={onChange} className="-mr-1.5 min-h-11 flex-none rounded-btn px-2 text-sm font-semibold text-primary">
        Change
      </button>
    </div>
  );
}
