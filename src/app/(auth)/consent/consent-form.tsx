"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { acceptPrivacy, type AuthFormState } from "../actions";
import { PrivacyCheckbox } from "../signup/signup-form";

const initialState: AuthFormState = {};

export function ConsentForm() {
  const [state, formAction, pending] = useActionState(acceptPrivacy, initialState);
  return (
    <form action={formAction} className="grid gap-4">
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <Link
        href="/privacy"
        target="_blank"
        className="inline-flex min-h-11 items-center font-semibold text-primary underline"
      >
        Read the full Privacy Notice
      </Link>
      <PrivacyCheckbox />
      <Button type="submit" block disabled={pending}>
        {pending ? "Saving…" : "Accept and continue"}
      </Button>
    </form>
  );
}
