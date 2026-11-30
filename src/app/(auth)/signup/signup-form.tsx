"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import { signup, type AuthFormState } from "../actions";

const initialState: AuthFormState = {};

// The server checks the role again; these values are only what the form offers.
const roleOptions = [
  { value: "customer", title: "I want to order food", sub: "Find vendors near you and order." },
  { value: "vendor", title: "I sell food", sub: "Take orders for your home kitchen or stall." },
] as const;

export function SignupForm() {
  const [state, formAction, pending] = useActionState(signup, initialState);

  if (state.notice) return <Notice tone="info">{state.notice}</Notice>;

  return (
    <form action={formAction} className="grid gap-4">
      {state.error && <Notice tone="error">{state.error}</Notice>}

      <fieldset className="grid gap-2.5">
        <legend className="mb-1.5 text-[13.5px] font-bold text-ink-2">
          How will you use Klows?
        </legend>
        {roleOptions.map((opt) => (
          <label
            key={opt.value}
            className="group flex min-h-11 cursor-pointer items-start gap-3 rounded-[14px] bg-white p-3.5 shadow-[inset_0_0_0_1.5px_var(--color-line)] has-checked:bg-green-50 has-checked:shadow-[inset_0_0_0_2px_var(--color-primary)] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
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
              className="mt-px grid h-[22px] w-[22px] flex-none place-items-center rounded-full shadow-[inset_0_0_0_2px_#B4BEB6] group-has-checked:shadow-[inset_0_0_0_2px_var(--color-primary)]"
            >
              <span className="hidden h-[11px] w-[11px] rounded-full bg-primary group-has-checked:block" />
            </span>
            <span>
              <span className="block text-[15.5px] font-bold">{opt.title}</span>
              <span className="block text-[13px] text-ink-2">{opt.sub}</span>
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
      <Button type="submit" block disabled={pending} className="mt-1">
        {pending ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}
