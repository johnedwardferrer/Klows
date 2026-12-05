"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Turnstile, captchaOn } from "@/components/auth/turnstile";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { PRIVACY_FIELD, PRIVACY_FIELD_VALUE } from "@/lib/privacy";
import { signup, type AuthFormState } from "../actions";

const initialState: AuthFormState = {};

// The server checks the role again; these values are only what the form offers.
const roleOptions = [
  { value: "customer", title: "I want to order food", sub: "Find vendors near you and order." },
  { value: "vendor", title: "I sell food", sub: "Take orders for your home kitchen or stall." },
] as const;

export function SignupForm() {
  const [state, formAction, pending] = useActionState(signup, initialState);
  // Step 20: the CAPTCHA token (the widget resets after every answer: one token, one try).
  const [token, setToken] = useState<string | null>(null);

  if (state.notice) return <Notice tone="info">{state.notice}</Notice>;

  return (
    <form action={formAction} className="grid gap-4">
      {state.error && <Notice tone="error">{state.error}</Notice>}

      <fieldset className="grid gap-2.5">
        <legend className="mb-1.5 text-[13.5px] font-semibold text-ink">
          How will you use Klows?
        </legend>
        {roleOptions.map((opt) => (
          <label
            key={opt.value}
            className="group flex min-h-11 cursor-pointer items-start gap-3 rounded-btn bg-surface p-3.5 ring-[1.5px] ring-line ring-inset has-checked:bg-primary-soft has-checked:ring-2 has-checked:ring-primary has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
          >
            <input
              type="radio"
              name="role"
              value={opt.value}
              required
              defaultChecked={state.values?.role === opt.value}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className="mt-px grid h-[22px] w-[22px] flex-none place-items-center rounded-full ring-2 ring-muted/50 ring-inset group-has-checked:ring-primary"
            >
              <span className="hidden h-[11px] w-[11px] rounded-full bg-primary group-has-checked:block" />
            </span>
            <span>
              <span className="block text-[15.5px] font-bold">{opt.title}</span>
              <span className="block text-[13px] text-muted">{opt.sub}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <TextField
        label="Full name"
        name="full_name"
        autoComplete="name"
        required
        maxLength={100}
        defaultValue={state.values?.full_name}
      />
      <TextField
        label="Phone number"
        name="phone"
        type="tel"
        autoComplete="tel"
        required
        maxLength={30}
        defaultValue={state.values?.phone}
      />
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
        autoComplete="new-password"
        required
        minLength={6}
        maxLength={72}
        hint="At least 6 characters."
      />
      <PrivacyCheckbox defaultChecked={state.values?.privacy} />
      <Turnstile onToken={setToken} resetSignal={state} />
      <Button type="submit" block disabled={pending || (captchaOn && !token)} className="mt-1">
        {pending ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}

// Step 18: unticked and required (the server checks it again and saves the consent).
export function PrivacyCheckbox({ defaultChecked }: { defaultChecked?: boolean }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[14px]">
      <input
        type="checkbox"
        name={PRIVACY_FIELD}
        value={PRIVACY_FIELD_VALUE}
        required
        defaultChecked={defaultChecked}
        className="mt-0.5 h-5 w-5 flex-none accent-primary"
      />
      <span>
        I agree to the{" "}
        <Link href="/privacy" target="_blank" className="font-semibold text-primary underline">
          Privacy Notice
        </Link>
        : how Klows collects, uses and keeps my details.
      </span>
    </label>
  );
}
