import type { Metadata } from "next";
import { AccountForms } from "@/components/account/account-forms";
import { PrivacyLinks } from "@/components/account/privacy-links";
import { LogoutButton } from "@/components/logout-button";
import { Notice } from "@/components/ui/notice";
import { TopBar } from "@/components/ui/top-bar";
import { requireRole } from "@/lib/auth/require-role";
import { BlockedCustomersCard } from "@/components/vendor/block-customer";
import { loadBlockedCustomers } from "@/lib/blocks-server";
import type { BlockedCustomer } from "@/lib/blocks";
import { changePassword, saveAccount } from "../actions";

export const metadata: Metadata = { title: "Account · Klows" };

// Step 13: the vendor's own account (name, phone, address, password). Reached from the
// Store tab's "Your account" row; the 4 tabs stay.
export default async function VendorAccountPage() {
  const { supabase, userId } = await requireRole("vendor");
  const [{ data: profile, error }, { data: claims }, blocked] = await Promise.all([
    supabase.from("profiles").select("full_name, phone, address").eq("id", userId).maybeSingle(),
    supabase.auth.getClaims(),
    // Step 20: the store's blocked customers (null = couldn't load).
    loadBlockedCustomers(supabase).catch((err: unknown): BlockedCustomer[] | null => {
      console.error("Loading blocked customers failed:", err);
      return null;
    }),
  ]);
  const email = typeof claims?.claims?.email === "string" ? claims.claims.email : null;

  return (
    <main>
      <TopBar title="Your account" fallback="/vendor/store" />
      <div className="grid grid-cols-1 gap-4 px-4 pt-4 pb-6">
        {error || !profile ? (
          <Notice tone="error">We couldn&apos;t load your details. Please refresh the page.</Notice>
        ) : (
          <AccountForms
            initial={{ full_name: profile.full_name ?? "", phone: profile.phone ?? "", address: profile.address ?? "" }}
            email={email}
            addressHint="Only you see this. Customers see your store's pickup address instead."
            saveAccount={saveAccount}
            changePassword={changePassword}
          />
        )}
        <BlockedCustomersCard initial={blocked ?? []} loadFailed={blocked === null} />
        <PrivacyLinks deleteHref="/vendor/account/delete" />

        <LogoutButton />
      </div>
    </main>
  );
}
