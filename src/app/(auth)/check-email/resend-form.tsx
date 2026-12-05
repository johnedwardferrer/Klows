"use client";

import { useActionState, useState } from "react";
import { Turnstile, captchaOn } from "@/components/auth/turnstile";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { resendConfirmation, type AuthFormState } from "../actions";

const initialState: AuthFormState = {};

// Step 20: "Send the link again" (Supabase Auth's resend, with its own CAPTCHA token).
export function ResendForm({ email }: { email: string }) {
  const [state, formAction, pending] = useActionState(resendConfirmation, initialState);
  const [token, setToken] = useState<string | null>(null);

  return (
    <form action={formAction} className="grid gap-4">
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {state.notice && <Notice tone="info">{state.notice}</Notice>}
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        required
        defaultValue={state.values?.email ?? email}
      />
      <Turnstile onToken={setToken} resetSignal={state} />
      <Button type="submit" block variant="secondary" disabled={pending || (captchaOn && !token)}>
        {pending ? "Sending…" : "Send the link again"}
      </Button>
    </form>
  );
}
