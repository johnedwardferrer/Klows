"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useNotifications } from "@/components/notifications/notification-provider";
import { PUSH_TEXT, type PushState } from "@/lib/push";
import { currentPushState, pushIsOn, turnOffPush, turnOnPush } from "@/lib/push-client";
import { createClient } from "@/lib/supabase/client";

// Step 15b: "Phone notifications" (customer Account, vendor Store tab). Asks the browser
// only when the button is tapped, never on page load. Saved per phone and account.
export function PushCard({ text }: { text?: string }) {
  const { userId } = useNotifications();
  // null = still checking this phone (the first paint on the server knows nothing).
  const [state, setState] = useState<PushState | null>(null);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const s = currentPushState();
    void pushIsOn(userId)
      .catch(() => false)
      .then((isOn) => {
        if (!live) return;
        setState(s);
        setOn(isOn);
      });
    return () => {
      live = false;
    };
  }, [userId]);

  async function turnOn() {
    setBusy(true);
    setError(null);
    const failed = await turnOnPush(createClient(), userId);
    setBusy(false);
    setState(currentPushState());
    if (failed) setError(failed);
    else setOn(true);
  }

  async function turnOff() {
    setBusy(true);
    setError(null);
    const failed = await turnOffPush(createClient(), userId);
    setBusy(false);
    if (failed) setError(failed);
    else setOn(false);
  }

  return (
    <section className="rounded-card bg-surface p-4 shadow-card" aria-busy={state === null}>
      <h2 className="text-[15.5px] font-semibold">{PUSH_TEXT.title}</h2>
      <p className="mt-0.5 text-[13px] text-muted">{on ? PUSH_TEXT.on : (text ?? PUSH_TEXT.off)}</p>

      <div className="mt-3 grid grid-cols-1 gap-2.5">
        {state === null && <div className="h-11 animate-pulse rounded-btn bg-line" aria-label="Checking this phone" />}
        {state === "ios_home_screen" && <Notice tone="info">{PUSH_TEXT.ios}</Notice>}
        {state === "unsupported" && <Notice tone="info">{PUSH_TEXT.unsupported}</Notice>}
        {state === "blocked" && !error && <Notice tone="info">{PUSH_TEXT.blocked}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        {state === "available" &&
          (on ? (
            <Button type="button" variant="secondary" block disabled={busy} onClick={turnOff}>
              {busy ? "Turning off…" : "Turn off notifications"}
            </Button>
          ) : (
            <Button type="button" block disabled={busy} onClick={turnOn}>
              {busy ? "Turning on…" : "Turn on notifications"}
            </Button>
          ))}
      </div>
    </section>
  );
}
