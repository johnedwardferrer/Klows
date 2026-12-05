import { NextResponse } from "next/server";
import { sendNotification, setVapidDetails } from "web-push";
import { sendPushFor, webhookAuthorized, webhookId, type PushSender } from "@/lib/push-server";
import { createAdminClient } from "@/lib/supabase/admin";

// Step 15b: the database asks this route to send a notification as a push (the
// push_notification triggers, through pg_net). Server only. The caller must send
// "Authorization: Bearer <PUSH_WEBHOOK_SECRET>"; the body carries only the notification's
// id, and everything else is read from the database with the secret key.
// Not behind the login proxy (see src/proxy.ts): the database has no user session.

export const dynamic = "force-dynamic";

let vapidReady = false;

function sender(): PushSender | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;
  if (!vapidReady) {
    setVapidDetails(subject, publicKey, privateKey);
    vapidReady = true;
  }
  return (target, payload, options) => sendNotification(target, payload, { ...options, timeout: 8000 });
}

export async function POST(request: Request) {
  if (!(await webhookAuthorized(request.headers.get("authorization"), process.env.PUSH_WEBHOOK_SECRET))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const id = webhookId(body);
  if (id === null) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const send = sender();
  if (!send) return NextResponse.json({ error: "push_not_configured" }, { status: 503 });

  try {
    const result = await sendPushFor(createAdminClient(), id, send);
    return NextResponse.json(result);
  } catch (e) {
    console.error("push failed", id, e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "failed", id }, { status: 500 });
  }
}
