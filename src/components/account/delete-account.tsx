"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import type { DeleteAccountState } from "@/lib/account-delete-action";
import { DELETE_CONFIRM_MAX_PASSWORD, DELETING_KEY } from "@/lib/privacy";

const card = "rounded-card bg-surface p-4 shadow-card";

const REMOVED = {
  customer: [
    "Your name, phone number, address and email",
    "Your favorites and notifications",
    "The delivery address, delivery spot and note on your past orders",
    "The comments in your reviews and the text of your chat messages",
    "Your login (you can't log in again)",
  ],
  vendor: [
    "Your name, phone number, address and email",
    "Your store from the map and lists, its food, photos and hours",
    "Your store's pin, pickup address, phone and description",
    "Your replies to reviews and the text of your chat messages",
    "Your notifications and your login (you can't log in again)",
  ],
} as const;

const KEPT = {
  customer:
    "Your past orders stay for the stores' records as \"Deleted user\", with no name, phone or address. Your star ratings stay, without the comment. The stores still see that messages existed (\"Message removed\").",
  vendor:
    "Your store's past orders stay for the customers' records with only the store's name. Customers' reviews stay, without your replies. Customers still see that messages existed (\"Message removed\").",
} as const;

const initial: DeleteAccountState = {};

// Step 18: the "Delete my account" confirm screen (both roles). The Server Action checks the
// password, does everything, logs this phone out and sends it to "/?deleted=1", where
// ClearDeletedData removes this account's Klows data from the phone (the id is noted in
// sessionStorage on submit, since the server ends the session).
export function DeleteAccountForm({
  userId,
  role,
  action,
  activeOrders,
  ordersHref,
}: {
  userId: string;
  role: "customer" | "vendor";
  action: (prev: DeleteAccountState, formData: FormData) => Promise<DeleteAccountState>;
  activeOrders: number | null;
  ordersHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, initial);

  const blocked = activeOrders !== null && activeOrders > 0;

  return (
    <div className="grid grid-cols-1 gap-4">
      <section className={card}>
        <h2 className="text-lg font-bold">This can&apos;t be undone</h2>
        <p className="mt-1 text-[14px] text-muted">Deleting your account removes:</p>
        <ul className="mt-2 grid list-disc gap-1 pl-5 text-[14px]">
          {REMOVED[role].map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <h3 className="mt-4 text-[15px] font-bold">What stays</h3>
        <p className="mt-1 text-[14px] text-muted">{KEPT[role]}</p>
        <p className="mt-3 text-[13.5px]">
          <Link href="/privacy" className="font-semibold text-primary underline">
            Read the Privacy Notice
          </Link>
        </p>
      </section>

      {blocked ? (
        <section className="grid gap-3">
          <Notice tone="error">
            You have {activeOrders} {activeOrders === 1 ? "order" : "orders"} that {activeOrders === 1 ? "isn't" : "aren't"} finished
            yet. Finish or cancel {activeOrders === 1 ? "it" : "them"} first, then delete your account.
          </Notice>
          <Link
            href={ordersHref}
            className="inline-flex min-h-11 items-center justify-center rounded-btn font-semibold text-primary underline"
          >
            Go to your orders
          </Link>
        </section>
      ) : (
        <form
          action={formAction}
          onSubmit={() => {
            try {
              window.sessionStorage.setItem(DELETING_KEY, userId);
            } catch {
              // Storage blocked: nothing saved to clear later either.
            }
          }}
          className={`${card} grid gap-4`}
        >
          {activeOrders === null && (
            <Notice tone="info">We couldn&apos;t check your orders. You can still try; Klows checks again.</Notice>
          )}
          {state.error && <Notice tone="error">{state.error}</Notice>}
          <TextField
            label="Your password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={DELETE_CONFIRM_MAX_PASSWORD}
            hint="To make sure it's you."
          />
          <Button type="submit" block disabled={pending}>
            {pending ? "Deleting…" : "Delete my account"}
          </Button>
        </form>
      )}
    </div>
  );
}
