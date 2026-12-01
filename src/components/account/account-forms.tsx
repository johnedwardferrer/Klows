"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextAreaField, TextField } from "@/components/ui/text-field";
import {
  checkAccount,
  checkPasswordChange,
  type AccountField,
  type AccountInput,
  type PasswordField,
  type PasswordInput,
} from "@/lib/account";

type Result<K extends string> = { ok: true } | { ok: false; message: string; errors?: Partial<Record<K, string>> };

const card = "rounded-card bg-surface p-4 shadow-card";
const NETWORK = "We couldn't save that. Check your connection and try again.";

// "Your details" and "Change password" (Step 13), for both roles. Each page passes its own
// Server Actions (customer or vendor), which check the role and save with RLS.
export function AccountForms({
  initial,
  email,
  addressHint,
  saveAccount,
  changePassword,
}: {
  initial: AccountInput;
  email: string | null;
  addressHint?: string;
  saveAccount: (input: AccountInput) => Promise<Result<AccountField>>;
  changePassword: (input: PasswordInput) => Promise<Result<PasswordField>>;
}) {
  return (
    <>
      <DetailsForm initial={initial} email={email} addressHint={addressHint} save={saveAccount} />
      <PasswordForm change={changePassword} />
    </>
  );
}

function DetailsForm({
  initial,
  email,
  addressHint,
  save,
}: {
  initial: AccountInput;
  email: string | null;
  addressHint?: string;
  save: (input: AccountInput) => Promise<Result<AccountField>>;
}) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<AccountField, string>>>({});
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = JSON.stringify(values) !== JSON.stringify(saved);

  const field = (key: AccountField) => ({
    name: key,
    value: values[key],
    error: errors[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setValues((v) => ({ ...v, [key]: e.target.value }));
      setErrors((x) => ({ ...x, [key]: undefined }));
      setNote(null);
    },
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setNote(null);
    const checked = checkAccount(values);
    if (!checked.ok) {
      setErrors(checked.errors);
      setNote({ ok: false, text: "Check the fields marked in red." });
      return;
    }
    setSaving(true);
    try {
      const res = await save(values);
      if (res.ok) {
        const clean = {
          full_name: checked.value.full_name,
          phone: checked.value.phone ?? "",
          address: checked.value.address ?? "",
        };
        setValues(clean);
        setSaved(clean);
        setNote({ ok: true, text: "Your details are saved." });
        router.refresh();
      } else {
        setErrors(res.errors ?? {});
        setNote({ ok: false, text: res.message });
      }
    } catch {
      setNote({ ok: false, text: NETWORK });
    }
    setSaving(false);
  }

  return (
    <form onSubmit={submit} noValidate className={`${card} grid grid-cols-1 gap-4`} data-testid="details-form">
      <h2 className="text-[17px] font-bold tracking-tight">Your details</h2>
      <TextField label="Name" autoComplete="name" maxLength={100} {...field("full_name")} />
      <TextField label="Mobile number" type="tel" autoComplete="tel" maxLength={30} {...field("phone")} />
      <div className="grid gap-1.5">
        <span className="text-[13.5px] font-semibold">Email</span>
        <span className="min-w-0 text-[15px] font-semibold [overflow-wrap:anywhere]">{email ?? "Not set"}</span>
        <span className="text-[12.5px] text-muted">You log in with this. It can&apos;t be changed here.</span>
      </div>
      <TextAreaField label="Address" autoComplete="street-address" maxLength={200} hint={addressHint} {...field("address")} />
      {note && (note.ok ? <Notice tone="info">{note.text}</Notice> : <Notice tone="error">{note.text}</Notice>)}
      <Button type="submit" block disabled={saving || !changed}>
        {saving ? "Saving…" : "Save details"}
      </Button>
    </form>
  );
}

const EMPTY: PasswordInput = { current: "", next: "", confirm: "" };

function PasswordForm({ change }: { change: (input: PasswordInput) => Promise<Result<PasswordField>> }) {
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<PasswordField, string>>>({});
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const field = (key: PasswordField) => ({
    name: `password-${key}`,
    type: "password",
    value: values[key],
    error: errors[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setValues((v) => ({ ...v, [key]: e.target.value }));
      setErrors((x) => ({ ...x, [key]: undefined }));
      setNote(null);
    },
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setNote(null);
    const checked = checkPasswordChange(values);
    if (!checked.ok) {
      setErrors(checked.errors);
      return;
    }
    setSaving(true);
    try {
      const res = await change(values);
      if (res.ok) {
        setValues(EMPTY);
        setNote({ ok: true, text: "Password changed. Use your new password next time you log in." });
      } else {
        setErrors(res.errors ?? {});
        setNote({ ok: false, text: res.message });
      }
    } catch {
      setNote({ ok: false, text: "We couldn't change your password. Check your connection and try again." });
    }
    setSaving(false);
  }

  const filled = values.current && values.next && values.confirm;

  return (
    <form onSubmit={submit} noValidate className={`${card} grid grid-cols-1 gap-4`} data-testid="password-form">
      <h2 className="text-[17px] font-bold tracking-tight">Change password</h2>
      <TextField label="Current password" autoComplete="current-password" {...field("current")} />
      <TextField label="New password" autoComplete="new-password" hint="At least 6 characters." {...field("next")} />
      <TextField label="New password again" autoComplete="new-password" {...field("confirm")} />
      {note && (note.ok ? <Notice tone="info">{note.text}</Notice> : <Notice tone="error">{note.text}</Notice>)}
      <Button type="submit" block disabled={saving || !filled}>
        {saving ? "Changing…" : "Change password"}
      </Button>
    </form>
  );
}
