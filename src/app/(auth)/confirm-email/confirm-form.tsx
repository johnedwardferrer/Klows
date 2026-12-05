"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { CHECK_EMAIL_PATH } from "@/lib/auth/roles";
import { confirmEmail, type AuthFormState } from "../actions";

const initialState: AuthFormState = {};

export function ConfirmForm({ tokenHash }: { tokenHash: string }) {
  const [state, formAction, pending] = useActionState(confirmEmail, initialState);

  if (state.error) {
    return (
      <div className="grid gap-3">
        <Notice tone="error">{state.error}</Notice>
        <Link href={CHECK_EMAIL_PATH} className={buttonClass("secondary", "w-full")}>
          Send a new link
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction}>
      <input type="hidden" name="token_hash" value={tokenHash} />
      <input type="hidden" name="type" value="email" />
      <Button type="submit" block disabled={pending}>
        {pending ? "Confirming…" : "Confirm my email"}
      </Button>
    </form>
  );
}
