import type { Metadata } from "next";
import Link from "next/link";
import { ClearDeletedData } from "@/components/account/clear-deleted-data";
import { LogoutButton } from "@/components/logout-button";
import { Notice } from "@/components/ui/notice";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in · Klows" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, deleted } = await searchParams;
  // Set by proxy.ts / requireRole() when a logged-in user has no valid role.
  const accountProblem = error === "account";

  return (
    <>
      <h1 className="text-[26px] leading-tight font-bold tracking-tight">Log in</h1>
      <p className="mt-1 text-[15px] text-muted">Welcome back to Klows.</p>

      {deleted === "retry" && (
        <div className="mt-5">
          <ClearDeletedData />
          <Notice tone="info">
            Your details were removed, but we couldn&apos;t finish deleting your login. Log in
            once more to finish.
          </Notice>
        </div>
      )}

      {accountProblem && (
        <div className="mt-5 grid gap-3">
          <Notice tone="error">
            We couldn&apos;t load your account. Log out and try again, or log in with
            another account.
          </Notice>
          <LogoutButton />
        </div>
      )}

      <div className="mt-5">
        <LoginForm />
      </div>

      <p className="mt-6 text-center text-[15px] text-muted">
        New to Klows?{" "}
        <Link href="/signup" className="inline-flex min-h-11 items-center font-bold text-primary">
          Create an account
        </Link>
      </p>
    </>
  );
}
