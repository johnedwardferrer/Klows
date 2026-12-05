"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Turnstile, captchaOn } from "@/components/auth/turnstile";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { CHECK_EMAIL_PATH } from "@/lib/auth/roles";
import { login, type AuthFormState } from "../actions";

const initialState: AuthFormState = {};

export function LoginForm() {
  const [state, formAction, pending] = useActionState(login, initialState);
  // Step 20: the CAPTCHA token (each try needs a new one: the widget resets on every answer).
  const [token, setToken] = useState<string | null>(null);

  return (
    <form action={formAction} className="grid gap-4">
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {state.unconfirmed && (
        <Link href={CHECK_EMAIL_PATH} className="inline-flex min-h-11 items-center justify-center font-bold text-primary">
          Send the link again
        </Link>
      )}
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        required
        defaultValue={state.values?.email}
      />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      <Turnstile onToken={setToken} resetSignal={state} />
      <Button type="submit" block disabled={pending || (captchaOn && !token)} className="mt-1">
        {pending ? "Logging in…" : "Log in"}
      </Button>
    </form>
  );
}
