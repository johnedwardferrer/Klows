import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/components/logout-button";
import { Notice } from "@/components/ui/notice";
import { ACCOUNT_ERROR_PATH, LOGIN_PATH, homeFor } from "@/lib/auth/roles";
import { getViewer } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Account suspended · Klows" };

// Step 17: the only page a suspended account sees after logging in (proxy.ts and
// requireRole() send it here). The database refuses its orders, messages, reviews and
// reports, so this page is the explanation, not the protection.
export default async function SuspendedPage() {
  const supabase = await createClient();
  const viewer = await getViewer(supabase);
  if (viewer.kind === "anon") redirect(LOGIN_PATH);
  if (viewer.kind === "unknown") redirect(ACCOUNT_ERROR_PATH);
  if (!viewer.suspended) redirect(homeFor(viewer.role));

  return (
    <>
      <h1 className="text-[26px] leading-tight font-bold tracking-tight">Your account is suspended</h1>
      <p className="mt-2 text-[15px] text-muted">
        Klows suspended this account after a report. While it is suspended you can&apos;t place
        orders, send messages or write reviews
        {viewer.role === "vendor" ? ", and customers can't see your store" : ""}.
      </p>
      <div className="mt-5 grid gap-3">
        <Notice tone="info">If you think this is a mistake, contact the Klows team.</Notice>
        <LogoutButton />
      </div>
    </>
  );
}
