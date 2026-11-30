import type { Metadata } from "next";
import Link from "next/link";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Create account · Klows" };

export default function SignupPage() {
  return (
    <>
      <h1 className="text-[26px] leading-tight font-bold tracking-tight">
        Create your account
      </h1>
      <p className="mt-1 text-[15px] text-muted">
        Order from local home cooks, or sell your own food.
      </p>

      <div className="mt-5">
        <SignupForm />
      </div>

      <p className="mt-6 text-center text-[15px] text-muted">
        Already have an account?{" "}
        <Link href="/login" className="inline-flex min-h-11 items-center font-bold text-primary">
          Log in
        </Link>
      </p>
    </>
  );
}
