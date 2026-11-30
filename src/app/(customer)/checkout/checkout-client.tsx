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
import { useWhen } from "@/components/customer/when-provider";
import { Icon } from "@/components/icons";
import { Button, buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextAreaField } from "@/components/ui/text-field";
import { orderItems, orderTotal } from "@/lib/cart";
import { formatMinutes, formatPrice } from "@/lib/format";
import { paymentText, placeOrderMessage, type Fulfillment } from "@/lib/orders";
import { canServe, clock, reasonText, whenLabel } from "@/lib/serve-time";
import { vendorStatus } from "@/lib/vendors";
import { placeOrder } from "./actions";

type Profile = { full_name: string | null; phone: string | null; address: string | null };

const card = "rounded-card bg-surface p-4 shadow-card";

export function CheckoutClient({ profile }: { profile: Profile }) {
  const router = useRouter();
  const { ready, cart, subtotal, clear } = useCart();
  const check = useCartCheck(cart);
  const { when, now, lapsed, openPicker } = useWhen();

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
        <div className="grid gap-4 px-4 pt-4">
          <div className="h-[150px] animate-pulse rounded-card bg-surface shadow-card" />
          <div className="h-[150px] animate-pulse rounded-card bg-surface shadow-card" />
          <p className="text-center text-sm text-muted">Loading checkout…</p>
        </div>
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
  const offersDelivery = vendor?.offers_delivery ?? false;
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
  const storeOpen = vendor ? vendorStatus(vendor) === "open" : false;
  const blocked =
    check.state !== "ready" || !vendor || check.problems.messages.length > 0 || (serve !== null && !serve.ok);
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
      });
    } catch (err) {
      console.error("Placing the order failed:", err);
      result = { ok: false, code: "NETWORK" };
    }
    if (result.ok) {
      setPlacedId(result.orderId);
      router.replace(`/orders/${result.orderId}?placed=1`);
      clear();
      return;
    }
    setSending(false);
    setServerError(
      placeOrderMessage(result.code, {
        vendorName: vendor.name,
        minOrder: vendor.min_order,
        subtotal,
        when: when ? clock(when, vendor.timezone) : null,
      }),
    );
    // Show the store's current state (closed, full, items gone) and mark the cart.
    if (check.state === "ready") check.recheck();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <main className="pb-[120px]">
      <TopBar title="Checkout" fallback="/cart" />

      <div className="grid gap-4 px-4 pt-4">
        {serverError ? (
          <div className="grid gap-2">
            <Notice tone="error">{serverError}</Notice>
            <Link href="/cart" className="text-sm font-semibold text-primary">
              Back to cart
            </Link>
          </div>
        ) : (
          <CheckNotes check={check} />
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
              {offersDelivery ? "The vendor brings it to your address." : "This vendor doesn't deliver."}
            </Option>
          </fieldset>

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
                    ? `Ready by ${clock(serve.readyAt, vendor.timezone)} for ${fulfillment}.`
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
              <Notice tone="error">{reasonText(serve, when, vendor)}</Notice>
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
            <h2 className="text-[17px] font-bold">Order summary</h2>
            <span className="truncate text-[13px] text-muted">{cart.vendorName}</span>
          </div>
          <ul className="grid gap-2 text-[15px]">
            {cart.items.map((i) => (
              <li key={i.productId} className="flex gap-2">
                <span className="w-8 flex-none font-semibold text-muted">{i.qty}×</span>
                <span className="min-w-0 flex-1">{i.name}</span>
                <span className="font-semibold">{formatPrice(i.price * i.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 grid gap-1.5 border-t border-line pt-3 text-[15px]">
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
