import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { CHECK_EMAIL_PATH } from "@/lib/auth/roles";
import { parseConfirmLink } from "@/lib/captcha";
import { ConfirmForm } from "./confirm-form";

export const metadata: Metadata = { title: "Confirm your email · Klows" };

// Step 20: the link in the "Confirm your email" message opens this page
// (/confirm-email?token_hash=...&type=email; Supabase's "Confirm signup" template). The
// button, not the page load, uses the one-time link, because some mail apps open links by
// themselves to scan them. Works on any phone or browser, not only the one used to sign up.
export default async function ConfirmEmailPage({ searchParams }: PageProps<"/confirm-email">) {
  const { token_hash, type } = await searchParams;
  const link = parseConfirmLink(token_hash, type);

  return (
    <>
      <h1 className="text-[26px] leading-tight font-bold tracking-tight">Confirm your email</h1>
      {link ? (
        <>
          <p className="mt-2 text-[15px]">Tap the button to finish creating your Klows account.</p>
          <div className="mt-5">
            <ConfirmForm tokenHash={link.tokenHash} />
          </div>
        </>
      ) : (
        <div className="mt-5 grid gap-3">
          <Notice tone="error">
            This link isn&apos;t complete. Open the link from the email again, or send yourself a new one.
          </Notice>
          <Link href={CHECK_EMAIL_PATH} className={buttonClass("secondary", "w-full")}>
            Send a new link
          </Link>
        </div>
      )}
      <p className="mt-6 text-center text-[15px] text-muted">
        Already confirmed?{" "}
        <Link href="/login" className="inline-flex min-h-11 items-center font-bold text-primary">
          Log in
        </Link>
      </p>
    </>
  );
}
