import type { Metadata } from "next";
import Link from "next/link";
import { AccountForms } from "@/components/account/account-forms";
import { PrivacyLinks } from "@/components/account/privacy-links";
import { PushCard } from "@/components/notifications/push-card";
import { LocationRow } from "@/components/customer/location-row";
import { TopBar } from "@/components/ui/top-bar";
import { Icon } from "@/components/icons";
import { LogoutButton } from "@/components/logout-button";
import { Notice } from "@/components/ui/notice";
import { requireRole } from "@/lib/auth/require-role";
import { changePassword, saveAccount } from "./actions";

export const metadata: Metadata = { title: "Account · Klows" };

const card = "rounded-card bg-surface p-4 shadow-card";

export default async function AccountPage() {
  const { supabase, userId } = await requireRole("customer");
  const [{ data: profile, error }, { data: claims }] = await Promise.all([
    supabase.from("profiles").select("full_name, phone, address").eq("id", userId).maybeSingle(),
    supabase.auth.getClaims(),
  ]);
  const email = typeof claims?.claims?.email === "string" ? claims.claims.email : null;

  return (
    <main>
      <TopBar title="Account" bell />
      <div className="grid grid-cols-1 gap-5 px-4 pt-5">
        {(error || !profile) && <Notice tone="error">We couldn&apos;t load your details. Please refresh the page.</Notice>}
        {!error && profile && (
          <AccountForms
            initial={{ full_name: profile.full_name ?? "", phone: profile.phone ?? "", address: profile.address ?? "" }}
            email={email}
            addressHint="Filled in for you when you order for delivery."
            saveAccount={saveAccount}
            changePassword={changePassword}
          />
        )}

        <section className={`${card} py-1`}>
          <LocationRow />
          <Link href="/favorites" className="flex min-h-[52px] items-center gap-3 border-t border-line px-1 font-semibold">
            <Icon name="heart" />
            <span>Favorites</span>
            <Icon name="chev" className="ml-auto h-5 w-5 text-muted" />
          </Link>
          <Link href="/orders" className="flex min-h-[52px] items-center gap-3 border-t border-line px-1 font-semibold">
            <Icon name="receipt" />
            <span>Order history</span>
            <Icon name="chev" className="ml-auto h-5 w-5 text-muted" />
          </Link>
        </section>

        <PushCard />

        <PrivacyLinks deleteHref="/account/delete" />

        <LogoutButton />
      </div>
    </main>
  );
}
