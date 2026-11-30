"use client";

import { useState } from "react";
import { useCart } from "@/components/customer/cart-provider";
import { ActionBar } from "@/components/customer/action-bar";
import { Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { MAX_QTY, MIN_QTY, productQty } from "@/lib/cart";
import { formatPrice } from "@/lib/format";
import {
  chooseText,
  choiceHint,
  chosenOptions,
  defaultChoice,
  selectionProblem,
  toggleChoice,
  unitPrice,
  type OptionGroup,
} from "@/lib/product-options";
import type { Product } from "@/lib/vendors";

// The product's options (radio buttons for 'one' groups, checkboxes for 'many') and the
// bottom bar: quantity picker and "Add to cart" with the live total. "Add to cart" stays
// off until every required group has a choice. place_order() checks all of it again.
export function ProductActions({
  product,
  vendor,
  groups,
}: {
  product: Product;
  vendor: { id: string; name: string };
  groups: OptionGroup[];
}) {
  const { add, cart } = useCart();
  const [qty, setQty] = useState(1);
  // Required 'one' groups start on their free option ("Regular"), so one tap adds it.
  const [chosen, setChosen] = useState<string[]>(() => defaultChoice(groups));
  const step = (d: number) => setQty((q) => Math.min(MAX_QTY, Math.max(MIN_QTY, q + d)));
  const inCart = cart?.vendorId === vendor.id ? productQty(cart, product.id) : 0;

  const options = chosenOptions(groups, chosen);
  const unit = unitPrice(product.price, options);
  const problem = selectionProblem(groups, chosen);
  const hint =
    problem?.code === "OPTION_REQUIRED" && problem.group
      ? chooseText(problem.group)
      : problem
        ? "Check your choices"
        : null;

  return (
    <>
      {groups.length > 0 && (
        <div className="mt-6 grid gap-4">
          {groups.map((g) => {
            const picked = g.options.filter((o) => chosen.includes(o.id)).length;
            const full = g.kind === "many" && picked >= (g.max_choices ?? 1);
            return (
              <fieldset key={g.id} className="rounded-card bg-surface p-4 shadow-card" data-testid="option-group">
                <legend className="sr-only">{g.name}</legend>
                <div className="mb-1 flex items-start justify-between gap-3">
                  <div>
                    <h2 aria-hidden="true" className="text-[17px] font-bold">
                      {g.name}
                    </h2>
                    <p className="text-[13px] text-muted">{choiceHint(g)}</p>
                  </div>
                  {g.required ? (
                    <span
                      className={`flex-none rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                        picked > 0 ? "bg-open-soft text-open-ink" : "bg-primary-soft text-primary-dark"
                      }`}
                    >
                      {picked > 0 ? "Done" : "Required"}
                    </span>
                  ) : (
                    <span className="flex-none rounded-full bg-line px-2.5 py-0.5 text-[12px] font-semibold text-muted">
                      Optional
                    </span>
                  )}
                </div>
                <div className="divide-y divide-line">
                  {g.options.map((o) => {
                    const on = chosen.includes(o.id);
                    const disabled = !o.is_available || (!on && full);
                    return (
                      <label
                        key={o.id}
                        className={`flex min-h-12 items-center gap-3 py-2 ${disabled ? "text-muted" : "cursor-pointer"}`}
                      >
                        {/* No shared `name`: with one, the pre-selected radios sometimes came
                            up unchecked after hydration (radio-group syncing). `chosen` alone
                            decides what is checked; the fieldset groups them for screen readers. */}
                        <input
                          type={g.kind === "one" ? "radio" : "checkbox"}
                          value={o.id}
                          checked={on}
                          disabled={disabled}
                          // A radio only fires on change; onClick lets the picked option of
                          // an optional group be tapped again to clear it.
                          onClick={() => {
                            if (g.kind === "one" && on && !g.required) setChosen((c) => toggleChoice(groups, c, g.id, o.id));
                          }}
                          onChange={() => setChosen((c) => toggleChoice(groups, c, g.id, o.id))}
                          className="h-5 w-5 flex-none accent-primary"
                        />
                        <span className="min-w-0 flex-1">
                          {o.name}
                          {!o.is_available && <span className="ml-1.5 text-[12.5px]">· Not available</span>}
                        </span>
                        <span className="flex-none text-[14px] text-muted">
                          {o.extra_price > 0 ? `+${formatPrice(o.extra_price)}` : ""}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
        </div>
      )}

      <ActionBar>
        {hint && (
          <p className="mb-1.5 text-center text-[13px] font-semibold text-primary-dark" role="status">
            {hint}
          </p>
        )}
        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center rounded-full bg-line p-[3px]">
            <button
              type="button"
              onClick={() => step(-1)}
              disabled={qty <= MIN_QTY}
              aria-label="Decrease quantity"
              className="grid h-11 w-11 place-items-center rounded-full bg-surface shadow-card disabled:opacity-40"
            >
              <Icon name="minus" className="h-[17px] w-[17px]" />
            </button>
            <output aria-live="polite" aria-label="Quantity" className="min-w-[46px] text-center text-[19px] font-bold">
              {qty}
            </output>
            <button
              type="button"
              onClick={() => step(1)}
              disabled={qty >= MAX_QTY}
              aria-label="Increase quantity"
              className="grid h-11 w-11 place-items-center rounded-full bg-surface shadow-card disabled:opacity-40"
            >
              <Icon name="plus" className="h-[17px] w-[17px]" />
            </button>
          </div>
          <Button
            className="flex-1 justify-between! px-4"
            disabled={!!problem}
            onClick={() => {
              add(
                vendor,
                {
                  productId: product.id,
                  name: product.name,
                  price: unit,
                  emoji: product.emoji,
                  category: product.category,
                  options,
                },
                qty,
              );
              setQty(1);
              setChosen(defaultChoice(groups));
            }}
          >
            Add to cart
            <span data-testid="live-total">{formatPrice(unit * qty)}</span>
          </Button>
        </div>
        {inCart > 0 && !hint && (
          <p className="mt-1.5 text-center text-[12.5px] text-muted">{inCart} already in your cart</p>
        )}
      </ActionBar>
    </>
  );
}
