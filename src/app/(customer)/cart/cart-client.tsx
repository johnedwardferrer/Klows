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
import { cartCount, orderTotal } from "@/lib/cart";
import { categoryOf, toneFor } from "@/lib/categories";
import { formatPrice } from "@/lib/format";
import { optionsText } from "@/lib/product-options";
import { fulfillmentText } from "@/lib/vendors";

export function CartClient() {
  const { ready, cart, subtotal, setQty, remove, clear } = useCart();
  const check = useCartCheck(cart);
  const [confirmClear, setConfirmClear] = useState(false);

  if (!ready) return <CartLoading />;

  if (!cart) {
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

  const blocked = check.state !== "ready" || check.problems.messages.length > 0;
  const count = cartCount(cart);
  // For the budget note: the subtotal, plus the delivery fee when the store only delivers
  // (otherwise the customer picks pickup or delivery at checkout, which notes it again).
  const deliveryOnly = check.state === "ready" && check.vendor && !check.vendor.offers_pickup;
  const budgetAmount = deliveryOnly && check.vendor ? orderTotal(subtotal, check.vendor.delivery_fee) : subtotal;

  return (
    <main className="pb-[120px]">
      <TopBar
        title="Cart"
        bell
        end={
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="min-h-11 rounded-btn px-3 text-sm font-semibold text-muted active:bg-line"
          >
            Clear
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 px-4 pt-4">
        <Link href={`/store/${cart.vendorId}`} className="flex items-center gap-3 rounded-card bg-surface p-3.5 shadow-card">
          <FoodArt emoji={cart.items[0].emoji} tone={toneFor(cart.vendorId)} round className="w-12" />
          <div className="min-w-0 flex-1">
            <div className="text-xs text-muted">Ordering from</div>
            <div className="truncate font-bold">{cart.vendorName}</div>
          </div>
          <span className="text-sm font-semibold text-primary">Add more</span>
        </Link>

        <CheckNotes check={check} />

        <section aria-label="Items" className="divide-y divide-line rounded-card bg-surface shadow-card">
          {cart.items.map((item) => {
            const issue = check.state === "ready" ? check.problems.items[item.key] : undefined;
            return (
              <div key={item.key} className="flex gap-3 p-3.5">
                <FoodArt
                  emoji={item.emoji}
                  tone={categoryOf(item.category)?.tone ?? "mint"}
                  dim={!!issue}
                  className="w-16"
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
                    <QtyStepper qty={item.qty} name={item.name} onChange={(q) => setQty(item.key, q)} />
                    <span className="font-bold">{formatPrice(item.price * item.qty)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => remove(item.key)}
                  aria-label={`Remove ${item.name}`}
                  className="-mt-1.5 -mr-1.5 grid h-11 w-11 flex-none place-items-center rounded-full text-muted active:bg-line"
                >
                  <Icon name="trash" className="h-5 w-5" />
                </button>
              </div>
            );
          })}
        </section>

        <section className="rounded-card bg-surface p-4 shadow-card">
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
        </section>
      </div>

      <ActionBar>
        {blocked ? (
          <Button block disabled className="justify-between! px-4">
            Go to checkout
            <span>{formatPrice(subtotal)}</span>
          </Button>
        ) : (
          <Link href="/checkout" className={buttonClass("primary", "flex w-full justify-between! px-4")}>
            Go to checkout
            <span>{formatPrice(subtotal)}</span>
          </Link>
        )}
      </ActionBar>

      <BottomSheet open={confirmClear} onClose={() => setConfirmClear(false)} title="Clear your cart?">
        <p className="mb-5 text-muted">This removes all the food from your cart.</p>
        <div className="grid gap-2.5">
          <Button
            block
            onClick={() => {
              clear();
              setConfirmClear(false);
            }}
          >
            Clear cart
          </Button>
          <Button block variant="neutral" onClick={() => setConfirmClear(false)}>
            Keep my cart
          </Button>
        </div>
      </BottomSheet>
    </main>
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
