"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { blockCustomer, unblockCustomer } from "@/app/vendor/actions";
import { useVendor } from "@/components/vendor/vendor-provider";
import { blockMessage, type BlockedCustomer } from "@/lib/blocks";
import { formatDateTime } from "@/lib/format";

const BLOCKED_PATH = "/vendor/account#blocked";

async function safely<T extends { ok: boolean; message: string }>(call: () => Promise<T>): Promise<T | { ok: false; message: string }> {
  try {
    return await call();
  } catch {
    return { ok: false, message: blockMessage("NETWORK") };
  }
}

// Step 20: "Block this customer" on the vendor's order page. The order itself isn't
// changed; block_customer() takes the customer from the order.
export function BlockCustomerButton({
  orderId,
  customerName,
  initialBlocked,
}: {
  orderId: number;
  customerName: string;
  initialBlocked: boolean;
}) {
  const [blocked, setBlocked] = useState(initialBlocked);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (blocked) {
    return (
      <p className="flex min-h-11 items-center gap-1.5 text-center text-[13.5px] text-muted" data-testid="customer-blocked">
        <Icon name="shield" className="h-[17px] w-[17px]" />
        <span>
          You blocked this customer.{" "}
          <Link href={BLOCKED_PATH} className="font-semibold text-primary underline-offset-2 hover:underline">
            Manage
          </Link>
        </span>
      </p>
    );
  }

  async function confirm() {
    setBusy(true);
    setError("");
    const res = await safely(() => blockCustomer(orderId));
    setBusy(false);
    if (res.ok || res.message === blockMessage("ALREADY_BLOCKED")) {
      setBlocked(true);
      setOpen(false);
    } else {
      setError(res.message);
    }
  }

  const name = customerName || "this customer";
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center gap-1.5 px-1 text-[13.5px] font-semibold text-muted active:text-ink"
      >
        <Icon name="shield" className="h-[17px] w-[17px]" />
        Block this customer
      </button>
      <BottomSheet
        open={open}
        onClose={() => {
          if (!busy) setOpen(false);
        }}
        title={`Block ${name}?`}
        footer={
          <div className="grid gap-2.5">
            <Button block onClick={confirm} disabled={busy}>
              {busy ? "Blocking…" : "Block customer"}
            </Button>
            <Button block variant="neutral" onClick={() => setOpen(false)} disabled={busy}>
              Keep them
            </Button>
          </div>
        }
      >
        <div className="grid gap-3 pb-4 text-[15px]">
          <p>They won&apos;t be able to place new orders at your store. Other stores aren&apos;t affected.</p>
          <p className="text-muted">
            This order isn&apos;t changed: decline or cancel it here if you need to. You can unblock them any time
            from Your account.
          </p>
          {error && <Notice tone="error">{error}</Notice>}
        </div>
      </BottomSheet>
    </>
  );
}

// Step 20: "Blocked customers" on the vendor's account page, each with Unblock.
export function BlockedCustomersCard({ initial, loadFailed }: { initial: BlockedCustomer[]; loadFailed: boolean }) {
  const timeZone = useVendor().store.timezone;
  const [list, setList] = useState(initial);
  const [confirming, setConfirming] = useState<BlockedCustomer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function unblock() {
    if (!confirming) return;
    setBusy(true);
    setError("");
    const res = await safely(() => unblockCustomer(confirming.id));
    setBusy(false);
    if (res.ok || res.message === blockMessage("BLOCK_NOT_FOUND")) {
      setList((l) => l.filter((b) => b.id !== confirming.id));
      setDone(res.ok ? res.message : "");
      setConfirming(null);
    } else {
      setError(res.message);
    }
  }

  return (
    <section id="blocked" className="scroll-mt-20 rounded-card bg-surface p-4 shadow-card" aria-labelledby="blocked-title">
      <h2 id="blocked-title" className="text-[17px] font-bold">
        Blocked customers
      </h2>
      <p className="mt-1 text-[13.5px] text-muted">
        They can&apos;t place orders at your store. Block a customer from one of their orders.
      </p>
      {done && (
        <div className="mt-3">
          <Notice tone="info">{done}</Notice>
        </div>
      )}
      {loadFailed ? (
        <div className="mt-3">
          <Notice tone="error">We couldn&apos;t load your blocked customers. Please refresh the page.</Notice>
        </div>
      ) : list.length === 0 ? (
        <p className="mt-3 text-[14.5px] text-muted" data-testid="blocked-empty">
          You haven&apos;t blocked anyone.
        </p>
      ) : (
        <ul className="mt-3 grid gap-2" data-testid="blocked-list">
          {list.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-3 rounded-btn border border-line px-3.5 py-2.5">
              <span className="grid min-w-0">
                <span className="truncate text-[15px] font-semibold">{b.customer_name}</span>
                <span className="text-[12.5px] text-muted">
                  {b.order_id ? `From order #${b.order_id}` : "Blocked"}
                  {b.created_at && timeZone ? ` · ${formatDateTime(b.created_at, timeZone)}` : ""}
                </span>
              </span>
              <button
                type="button"
                className="inline-flex min-h-11 shrink-0 items-center rounded-btn border-[1.5px] border-primary bg-surface px-4 text-[14px] font-bold text-primary active:scale-[.98]"
                onClick={() => {
                  setError("");
                  setDone("");
                  setConfirming(b);
                }}
              >
                Unblock
              </button>
            </li>
          ))}
        </ul>
      )}
      <BottomSheet
        open={!!confirming}
        onClose={() => {
          if (!busy) setConfirming(null);
        }}
        title={`Unblock ${confirming?.customer_name ?? "this customer"}?`}
        footer={
          <div className="grid gap-2.5">
            <Button block onClick={unblock} disabled={busy}>
              {busy ? "Unblocking…" : "Unblock customer"}
            </Button>
            <Button block variant="neutral" onClick={() => setConfirming(null)} disabled={busy}>
              Keep blocked
            </Button>
          </div>
        }
      >
        <div className="grid gap-3 pb-4 text-[15px]">
          <p>They&apos;ll be able to place orders at your store again.</p>
          {error && <Notice tone="error">{error}</Notice>}
        </div>
      </BottomSheet>
    </section>
  );
}
