import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { CHECK_EMAIL_COOKIE, cleanEmail } from "@/lib/captcha";
import { ResendForm } from "./resend-form";

export const metadata: Metadata = { title: "Check your email · Klows" };

// Step 20: after sign-up when email confirmation is on, and from "Send the link again" on
// the login page. The address comes from a short-lived cookie set by the sign-up/login
// action (never from the URL); without it the person types it.
export default async function CheckEmailPage() {
  const email = cleanEmail((await cookies()).get(CHECK_EMAIL_COOKIE)?.value);

  return (
    <>
      <div className="grid h-14 w-14 place-items-center rounded-full bg-primary-soft text-[28px]" aria-hidden>
        ✉️
      </div>
      <h1 className="mt-4 text-[26px] leading-tight font-bold tracking-tight">Check your email</h1>
      {email ? (
        <p className="mt-2 text-[15px]">
          We sent a link to <strong className="[overflow-wrap:anywhere]">{email}</strong>. Tap it to confirm your
          account and log in.
        </p>
      ) : (
        <p className="mt-2 text-[15px]">
          We sent you a link when you created your account. Tap it to confirm your account and log in.
        </p>
      )}
      <p className="mt-2 text-[14px] text-muted">
        It can take a minute. Check your spam folder too. The link works once.
      </p>

      <h2 className="mt-6 text-[17px] font-bold">Didn&apos;t get it?</h2>
      <div className="mt-3">
        <ResendForm email={email ?? ""} />
      </div>

      <p className="mt-6 text-center text-[15px] text-muted">
        Already confirmed?{" "}
        <Link href="/login" className="inline-flex min-h-11 items-center font-bold text-primary">
          Log in
        </Link>
      </p>
    </>
  );
}
