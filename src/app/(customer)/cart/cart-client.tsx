"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionBar } from "@/components/customer/action-bar";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { useCart } from "@/components/customer/cart-provider";
import { EmptyState } from "@/components/ui/empty-state";
import { QtyStepper } from "@/components/customer/qty-stepper";
import { Pill } from "@/components/ui/status-pill";
import { TopBar } from "@/components/ui/top-bar";
import { useCartCheck } from "@/components/customer/use-cart-check";
import { CheckNotes } from "@/components/customer/cart-check-notes";
import { BudgetNote } from "@/components/customer/budget-bits";
import { FoodArt } from "@/components/food-art";
import { Icon } from "@/components/icons";
import { Button, buttonClass } from "@/components/ui/button";
import { cartCount, cartSubtotal, orderTotal, type Cart } from "@/lib/cart";
import { categoryOf, toneFor } from "@/lib/categories";
import { formatPrice } from "@/lib/format";
import { MAX_PENDING_ORDERS } from "@/lib/orders";
import { optionsText } from "@/lib/product-options";
import { fulfillmentText } from "@/lib/vendors";

// The cart: food from one or more stores. Each store's food is its own order, checked out
// on its own (/checkout?store=<id>); place_order() is called once per store.
export function CartClient() {
  const { ready, carts, clear } = useCart();
  // Which food the "Clear" sheet removes: one store's ("Remove"), or everything ("all").
  const [confirmClear, setConfirmClear] = useState<string | null>(null);

  if (!ready) return <CartLoading />;

  if (!carts.length) {
    return (
      <main>
        <TopBar title="Cart" bell />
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
          Add food from a vendor near you and it will show up here.
        </EmptyState>
      </main>
    );
  }

  const single = carts.length === 1;
  const clearing = confirmClear && confirmClear !== "all" ? carts.find((c) => c.vendorId === confirmClear) : null;

  return (
    <main className={single ? "pb-[120px]" : "pb-6"}>
      <TopBar
        title="Cart"
        bell
        end={
          <button
            type="button"
            onClick={() => setConfirmClear("all")}
            className="min-h-11 rounded-btn px-3 text-sm font-semibold text-muted active:bg-line"
          >
            Clear
          </button>
        }
      />

      <div className={`grid grid-cols-1 px-4 pt-4 ${single ? "gap-4" : "gap-6"}`}>
        {!single && (
          <p className="rounded-btn bg-primary-soft px-3.5 py-3 text-[13.5px] leading-snug text-primary-dark" data-testid="many-stores">
            Your cart has food from {carts.length} stores. Each store is a separate order with its own fee and
            pickup or delivery, so check out one store at a time. You can have {MAX_PENDING_ORDERS} orders waiting for a
            store to accept at a time.
          </p>
        )}
        {carts.map((cart, i) => (
          <StoreCart
            key={cart.vendorId}
            cart={cart}
            single={single}
            label={single ? undefined : `Order ${i + 1} of ${carts.length}`}
            onRemove={() => setConfirmClear(cart.vendorId)}
          />
        ))}
      </div>

      <BottomSheet
        open={!!confirmClear}
        onClose={() => setConfirmClear(null)}
        title={clearing ? `Remove ${clearing.vendorName}?` : "Clear your cart?"}
      >
        <p className="mb-5 text-muted">
          {clearing
            ? `This removes the food from ${clearing.vendorName}. Food from other stores stays in your cart.`
            : "This removes all the food from your cart."}
        </p>
        <div className="grid gap-2.5">
          <Button
            block
            onClick={() => {
              clear(clearing ? clearing.vendorId : undefined);
              setConfirmClear(null);
            }}
          >
            {clearing ? "Remove this store's food" : "Clear cart"}
          </Button>
          <Button block variant="neutral" onClick={() => setConfirmClear(null)}>
            Keep my cart
          </Button>
        </div>
      </BottomSheet>
    </main>
  );
}

// One store's food: the store, its checks, the items, its subtotal and its own checkout.
// With one store: three cards and the checkout button in the sticky bottom bar, as before.
// With several: ONE card per store (ube header band "Order 1 of 2", items, a tinted footer
// with its own checkout button), so it is clear where one store's order ends.
function StoreCart({
  cart,
  single,
  label,
  onRemove,
}: {
  cart: Cart;
  single: boolean;
  label?: string;
  onRemove: () => void;
}) {
  const { setQty, remove } = useCart();
  const check = useCartCheck(cart);
  const subtotal = cartSubtotal(cart);
  const blocked = check.state !== "ready" || check.problems.messages.length > 0;
  const count = cartCount(cart);
  // For the budget note: the subtotal, plus the delivery fee when the store only delivers
  // (otherwise the customer picks pickup or delivery at checkout, which notes it again).
  const deliveryOnly = check.state === "ready" && check.vendor && !check.vendor.offers_pickup;
  const budgetAmount = deliveryOnly && check.vendor ? orderTotal(subtotal, check.vendor.delivery_fee) : subtotal;
  const href = `/checkout?store=${encodeURIComponent(cart.vendorId)}`;
  // With several stores the card's header already names the store, so the button stays short.
  const buttonText = single ? "Go to checkout" : "Check out this order";

  const checkout = blocked ? (
    <Button block disabled className="justify-between! gap-3 px-4">
      <span className="min-w-0 truncate">{buttonText}</span>
      <span>{formatPrice(subtotal)}</span>
    </Button>
  ) : (
    <Link href={href} className={buttonClass("primary", "flex w-full justify-between! gap-3 px-4")}>
      <span className="min-w-0 truncate">{buttonText}</span>
      <span>{formatPrice(subtotal)}</span>
    </Link>
  );

  const storeLink = (
    <Link href={`/store/${cart.vendorId}`} className="flex min-w-0 flex-1 items-center gap-3">
      <FoodArt emoji={cart.items[0].emoji} tone={toneFor(cart.vendorId)} round className={single ? "w-12" : "w-11"} />
      <div className="min-w-0 flex-1">
        <div className={single ? "text-xs text-muted" : "text-xs font-semibold text-primary"}>{label ?? "Ordering from"}</div>
        <div className={single ? "truncate font-bold" : "line-clamp-2 leading-snug font-bold"}>{cart.vendorName}</div>
      </div>
      <span className="flex-none text-sm font-semibold text-primary">Add more</span>
    </Link>
  );

  const items = cart.items.map((item) => {
    const issue = check.state === "ready" ? check.problems.items[item.key] : undefined;
    return (
      <div key={item.key} className="flex gap-3 p-3.5">
        <FoodArt
          emoji={item.emoji}
          tone={categoryOf(item.category)?.tone ?? "mint"}
          photoUrl={check.state === "ready" ? check.photos.get(item.productId) : null}
          dim={!!issue}
          // self-start: a flex row would otherwise stretch the square tile into a tall one.
          className="w-16 self-start"
        />
        <div className="min-w-0 flex-1">
          <div className="leading-tight font-semibold">{item.name}</div>
          {item.options.length > 0 && (
            <div data-testid="item-options" className="mt-0.5 text-[13px] text-ink">
              {optionsText(item.options)}
            </div>
          )}
          <div className="mt-0.5 text-[13px] text-muted">{formatPrice(item.price)} each</div>
          {issue && (
            <div className="mt-1">
              <Pill tone="busy">{issue}</Pill>
            </div>
          )}
          <div className="mt-2 flex items-center justify-between gap-2">
            <QtyStepper qty={item.qty} name={item.name} onChange={(q) => setQty(cart.vendorId, item.key, q)} />
            <span className="font-bold tabular-nums">{formatPrice(item.price * item.qty)}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => remove(cart.vendorId, item.key)}
          aria-label={`Remove ${item.name}`}
          className="-mt-1.5 -mr-1.5 grid h-11 w-11 flex-none place-items-center rounded-full text-muted active:bg-line"
        >
          <Icon name="trash" className="h-5 w-5" />
        </button>
      </div>
    );
  });

  const summary = (
    <>
      <dl className="grid gap-2 text-[15px]">
        <div className="flex justify-between">
          <dt className="text-muted">Subtotal ({count} {count === 1 ? "item" : "items"})</dt>
          <dd className="font-semibold">{formatPrice(subtotal)}</dd>
        </div>
        {check.state === "ready" && check.vendor && check.vendor.min_order > 0 && (
          <div className="flex justify-between">
            <dt className="text-muted">Minimum order</dt>
            <dd className="font-semibold">{formatPrice(check.vendor.min_order)}</dd>
          </div>
        )}
      </dl>
      <BudgetNote amount={budgetAmount} className="mt-2.5" />
      <p className="mt-3 text-[13px] text-muted">
        {check.state === "ready" && check.vendor
          ? `${fulfillmentText(check.vendor)}. You choose at checkout. Cash only.`
          : "You choose pickup or delivery at checkout. Cash only."}
      </p>
    </>
  );

  if (single) {
    return (
      <section aria-label={cart.vendorName} className="grid grid-cols-1 gap-4" data-testid="store-cart">
        <div className="flex items-center gap-3 rounded-card bg-surface p-3.5 shadow-card">{storeLink}</div>
        <CheckNotes check={check} vendorId={cart.vendorId} />
        <div role="group" aria-label="Items" className="divide-y divide-line rounded-card bg-surface shadow-card">
          {items}
        </div>
        <div className="rounded-card bg-surface p-4 shadow-card">{summary}</div>
        <ActionBar>{checkout}</ActionBar>
      </section>
    );
  }

  return (
    <section
      aria-label={cart.vendorName}
      className="overflow-hidden rounded-card bg-surface shadow-card ring-1 ring-line"
      data-testid="store-cart"
    >
      <div className="flex items-center gap-3 border-b border-line bg-primary-soft py-3 pr-2 pl-3.5">
        {storeLink}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${cart.vendorName} from your cart`}
          className="grid h-11 w-11 flex-none place-items-center rounded-full text-muted active:bg-line"
        >
          <Icon name="trash" className="h-5 w-5" />
        </button>
      </div>
      <div className="grid grid-cols-1 gap-2.5 px-3.5 pt-3.5 empty:hidden">
        <CheckNotes check={check} vendorId={cart.vendorId} />
      </div>
      <div role="group" aria-label="Items" className="divide-y divide-line">
        {items}
      </div>
      <div className="border-t border-line bg-bg p-4">
        {summary}
        <div className="mt-4">{checkout}</div>
      </div>
    </section>
  );
}

function CartLoading() {
  return (
    <main aria-busy="true">
      <TopBar title="Cart" bell />
      <div className="grid grid-cols-1 gap-4 px-4 pt-4">
        <div className="h-[76px] animate-pulse rounded-card bg-surface shadow-card" />
        <div className="h-[220px] animate-pulse rounded-card bg-surface shadow-card" />
        <p className="text-center text-sm text-muted">Loading your cart…</p>
      </div>
    </main>
  );
}
