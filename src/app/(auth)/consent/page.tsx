import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { ACCOUNT_ERROR_PATH, LOGIN_PATH, SUSPENDED_PATH, homeFor } from "@/lib/auth/roles";
import { getViewer } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { ConsentForm } from "./consent-form";

export const metadata: Metadata = { title: "Privacy Notice · Klows" };

// Step 18: the one-time "Review and accept the Privacy Notice" screen. proxy.ts and
// requireRole() send every account that hasn't agreed to the current notice
// (profiles.privacy_version) here before it can use the app.
export default async function ConsentPage() {
  const supabase = await createClient();
  const viewer = await getViewer(supabase);
  if (viewer.kind === "anon") redirect(LOGIN_PATH);
  if (viewer.kind === "unknown") redirect(ACCOUNT_ERROR_PATH);
  if (!viewer.needsConsent) redirect(viewer.suspended ? SUSPENDED_PATH : homeFor(viewer.role));

  return (
    <>
      <h1 className="text-[26px] leading-tight font-bold tracking-tight">
        Review and accept the Privacy Notice
      </h1>
      <p className="mt-2 text-[15px] text-muted">
        Before you continue, please read how Klows collects, uses and keeps your details.
      </p>
      <ul className="mt-4 grid list-disc gap-1.5 pl-5 text-[14.5px]">
        <li>Klows keeps your name, mobile number, address, orders, reviews and chat messages.</li>
        <li>A store sees your phone number and delivery address only after it accepts your order.</li>
        <li>Your location stays on your phone, except the delivery spot of a delivery order.</li>
        <li>You can delete your account any time in Account.</li>
      </ul>
      <div className="mt-5">
        <ConsentForm />
      </div>
      <div className="mt-3">
        <LogoutButton />
      </div>
    </>
  );
}
