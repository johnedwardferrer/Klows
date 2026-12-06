import { Icon } from "@/components/icons";
import { formatClock, formatPrice } from "@/lib/format";
import { STATUS_TEXT, STATUS_TONE, type OrderItem, type OrderStatus, type TimelineStep } from "@/lib/orders";
import { requestedText } from "@/lib/serve-time";
import { Pill, PreorderTag } from "./status-pill";

// When the customer wants the order: "For 3:00 PM" or "ASAP" (in the store's time zone).
// Shown on vendor order cards, the vendor order page and the customer's tracking page.
// "ASAP" or "For 3:00 PM"; Step 21: a pre-order adds the ube "Pre-order" tag before it.
export function WantedPill({
  requestedAt,
  timeZone,
  preorder = false,
}: {
  requestedAt: string | null;
  timeZone: string;
  preorder?: boolean;
}) {
  const pill = (
    <span
      data-testid="wanted"
      className="inline-flex flex-none items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-[13px] font-bold whitespace-nowrap text-primary-dark"
    >
      <Icon name="clock" className="h-3.5 w-3.5" />
      {requestedText(requestedAt, timeZone)}
    </span>
  );
  if (!preorder || !requestedAt) return pill;
  return (
    <>
      <span data-testid="preorder-tag" className="inline-flex">
        <PreorderTag />
      </span>
      {pill}
    </>
  );
}

// Small pieces shared by the order screens.

export function OrderStatusPill({ status }: { status: OrderStatus }) {
  return <Pill tone={STATUS_TONE[status]}>{STATUS_TEXT[status]}</Pill>;
}

// Order timeline (prototype .tl): done steps get a check, the current step a ring.
export function Timeline({ steps, timeZone }: { steps: TimelineStep[]; timeZone: string }) {
  return (
    <ol className="grid">
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        const dot =
          s.state === "done"
            ? "bg-primary text-white"
            : s.state === "now"
              ? "bg-surface ring-[3px] ring-primary ring-inset"
              : s.state === "ended"
                ? "bg-muted text-white"
                : "bg-line";
        return (
          <li key={s.status} className="relative flex gap-3 pb-4 last:pb-0" aria-current={s.state === "now" ? "step" : undefined}>
            {!last && (
              <span
                aria-hidden="true"
                className={`absolute top-7 bottom-0 left-[13px] w-0.5 ${s.state === "done" ? "bg-primary" : "bg-line"}`}
              />
            )}
            <span className={`relative grid h-7 w-7 flex-none place-items-center rounded-full ${dot}`}>
              {s.state === "done" && <Icon name="check" className="h-4 w-4" />}
              {s.state === "ended" && <Icon name="x" className="h-4 w-4" />}
              {s.state === "now" && <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-primary" />}
            </span>
            <div className="min-w-0 pt-0.5">
              <div
                className={`font-semibold ${s.state === "todo" ? "text-muted" : s.state === "now" ? "font-bold text-primary-dark" : ""}`}
              >
                {s.label}
              </div>
              {(s.at || s.reason) && (
                <div className="text-[13px] text-muted">
                  {s.at && formatClock(s.at, timeZone)}
                  {s.at && s.reason && " · "}
                  {s.reason && `Reason: ${s.reason}`}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// An order line: price is the unit price (base + option extras).
type Line = Pick<OrderItem, "name" | "price" | "qty"> & { options?: { group: string; name: string }[] };

// Item lines with their options under the name. `detailed` (vendor order page) shows each
// option on its own line with its group ("Size: Large") so nothing is missed in the kitchen.
export function ItemLines({ items, detailed = false }: { items: Line[]; detailed?: boolean }) {
  return (
    <ul className="grid gap-2.5 text-[15px] tabular-nums">
      {items.map((i, n) => (
        <li key={n} className="flex gap-2">
          <span className="w-8 flex-none font-semibold text-muted">{i.qty}×</span>
          <div className="min-w-0 flex-1">
            <div>{i.name}</div>
            {!!i.options?.length &&
              (detailed ? (
                <ul data-testid="item-options" className="mt-0.5 grid text-[14px] text-ink">
                  {i.options.map((o, k) => (
                    <li key={k}>
                      <span className="text-muted">{o.group}:</span> <b className="font-semibold">{o.name}</b>
                    </li>
                  ))}
                </ul>
              ) : (
                <div data-testid="item-options" className="text-[13px] text-muted">
                  {i.options.map((o) => o.name).join(" · ")}
                </div>
              ))}
          </div>
          <span className="flex-none font-semibold">{formatPrice(i.price * i.qty)}</span>
        </li>
      ))}
    </ul>
  );
}

export function Totals({
  subtotal,
  deliveryFee,
  total,
  delivery,
}: {
  subtotal: number;
  deliveryFee: number;
  total: number;
  delivery: boolean;
}) {
  return (
    <dl className="grid gap-1.5 text-[15px] tabular-nums">
      <div className="flex justify-between">
        <dt className="text-muted">Subtotal</dt>
        <dd>{formatPrice(subtotal)}</dd>
      </div>
      <div className="flex justify-between">
        <dt className="text-muted">{delivery ? "Delivery fee" : "Pickup"}</dt>
        <dd>{deliveryFee > 0 ? formatPrice(deliveryFee) : "Free"}</dd>
      </div>
      <div className="flex justify-between text-lg font-bold">
        <dt>Total</dt>
        <dd>{formatPrice(total)}</dd>
      </div>
    </dl>
  );
}
