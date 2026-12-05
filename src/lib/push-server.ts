// Sends one notification as a push to every phone its user turned notifications on
// (Step 15b). Called by /api/push with a secret-key client (it reads any user's rows);
// no Next imports, so scripts/test-push.ts runs it with a fake sender.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Notification } from "./notifications.ts";
import { isPushEndpoint, pushOptions, pushPayload, subscriptionGone, type PushPayload } from "./push.ts";

export type PushTarget = { endpoint: string; keys: { p256dh: string; auth: string } };

// Sends one encrypted push. Resolves when the push service accepted it; rejects with an
// error that has `statusCode` when it answered with an error (web-push's WebPushError).
export type PushSender = (
  target: PushTarget,
  payload: string,
  options: { TTL: number; urgency: "high" | "normal" },
) => Promise<unknown>;

export type PushResult = {
  id: number;
  // skipped: no such notification, or it is already read (the user saw it in the app)
  status: "sent" | "skipped";
  sent: number;
  gone: number;
  failed: number;
};

export async function sendPushFor(admin: SupabaseClient, id: number, send: PushSender): Promise<PushResult> {
  const result: PushResult = { id, status: "skipped", sent: 0, gone: 0, failed: 0 };

  const { data: n, error } = await admin
    .from("notifications")
    .select("id, user_id, kind, title, body, link, order_id, read_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load notification ${id}: ${error.message}`);
  if (!n || n.read_at) return result;

  const { data: subs, error: subsError } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", n.user_id);
  if (subsError) throw new Error(`Couldn't load subscriptions: ${subsError.message}`);

  result.status = "sent";
  const payload: PushPayload = pushPayload(n as Pick<Notification, "id" | "kind" | "title" | "body" | "link" | "order_id">);
  const body = JSON.stringify(payload);
  const options = pushOptions(n.kind as Notification["kind"]);
  const goneIds: number[] = [];

  await Promise.all(
    (subs ?? []).map(async (s) => {
      // The table's CHECK already allows only push services; checked again before posting.
      if (!isPushEndpoint(s.endpoint)) {
        result.failed++;
        return;
      }
      try {
        await send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, options);
        result.sent++;
      } catch (e) {
        const code = (e as { statusCode?: number })?.statusCode;
        if (subscriptionGone(code)) {
          goneIds.push(s.id);
          result.gone++;
        } else {
          result.failed++;
        }
      }
    }),
  );

  if (goneIds.length > 0) {
    const { error: delError } = await admin.from("push_subscriptions").delete().in("id", goneIds);
    if (delError) throw new Error(`Couldn't remove old subscriptions: ${delError.message}`);
  }
  return result;
}

// The webhook's "Authorization: Bearer <secret>" header, compared in constant time.
export async function webhookAuthorized(header: string | null, secret: string | undefined): Promise<boolean> {
  if (!secret || secret.length < 16 || !header) return false;
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(given)),
    crypto.subtle.digest("SHA-256", enc.encode(secret)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// The webhook body: {"id": <notification id>}.
export function webhookId(body: unknown): number | null {
  const id = (body as { id?: unknown } | null)?.id;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
}
