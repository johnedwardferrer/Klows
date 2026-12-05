"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { Notice } from "@/components/ui/notice";
import { CAPTCHA_FIELD, CAPTCHA_LOAD_FAILED, turnstileSize } from "@/lib/captcha";
import { TURNSTILE_SITE_KEY } from "@/lib/config";

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

// True when this deployment has a Turnstile site key (NEXT_PUBLIC_TURNSTILE_SITE_KEY).
// Without one, no widget shows and the forms work as before (Supabase's CAPTCHA must then
// be off too).
export const captchaOn = TURNSTILE_SITE_KEY !== "";

// Step 20: the Cloudflare Turnstile widget, inside a form. Turnstile adds a hidden input
// named CAPTCHA_FIELD with the token; `onToken` tells the form when it has one (null =
// none yet, expired or failed). Change `resetSignal` (e.g. the form's last answer) to get
// a fresh token: each one works only once.
export function Turnstile({ onToken, resetSignal }: { onToken: (token: string | null) => void; resetSignal?: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const tokenCb = useRef(onToken);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    tokenCb.current = onToken;
  }, [onToken]);

  useEffect(() => {
    const el = box.current;
    const api = window.turnstile;
    if (!captchaOn || !ready || !el || !api) return;
    const id = api.render(el, {
      sitekey: TURNSTILE_SITE_KEY,
      theme: "light",
      size: turnstileSize(el.clientWidth),
      "response-field-name": CAPTCHA_FIELD,
      callback: (token: string) => {
        setFailed(false);
        tokenCb.current(token);
      },
      "expired-callback": () => tokenCb.current(null),
      "error-callback": () => {
        tokenCb.current(null);
        setFailed(true);
        // Let Turnstile retry by itself.
        return false;
      },
    });
    widget.current = id;
    return () => {
      widget.current = null;
      try {
        api.remove(id);
      } catch {
        // Already gone.
      }
    };
  }, [ready]);

  // A new try needs a new token.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (widget.current && window.turnstile) {
      tokenCb.current(null);
      window.turnstile.reset(widget.current);
    }
  }, [resetSignal]);

  if (!captchaOn) return null;
  return (
    <div className="grid gap-2">
      {/* onReady also runs on every later mount once the script is there (another form). */}
      <Script src={SCRIPT} strategy="afterInteractive" onReady={() => setReady(true)} onError={() => setFailed(true)} />
      <div ref={box} className="min-h-[65px] w-full" data-testid="captcha" />
      {failed && <Notice tone="error">{CAPTCHA_LOAD_FAILED}</Notice>}
    </div>
  );
}
