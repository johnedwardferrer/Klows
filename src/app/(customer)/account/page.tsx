import type { Metadata } from "next";
import Link from "next/link";
import { LocationRow } from "@/components/customer/location-row";
import { TopBar } from "@/components/customer/top-bar";
import { Icon } from "@/components/icons";
import { LogoutButton } from "@/components/logout-button";
import { Notice } from "@/components/ui/notice";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = { title: "Account · Klows" };

const card =
  "rounded-[20px] bg-white p-4 shadow-[0_1px_2px_rgba(20,33,26,.06),0_2px_8px_rgba(20,33,26,.05)]";

export default async function AccountPage() {
  const { supabase, userId } = await requireRole("customer");
  const [{ data: profile, error }, { data: claims }] = await Promise.all([
    supabase.from("profiles").select("full_name, phone, address").eq("id", userId).maybeSingle(),
    supabase.auth.getClaims(),
  ]);
  const email = typeof claims?.claims?.email === "string" ? claims.claims.email : null;

  return (
    <main>
      <TopBar title="Account" />
      <div className="grid gap-3 px-4 pt-3.5">
        {error && <Notice tone="error">We couldn&apos;t load your details. Please refresh the page.</Notice>}
        <section className={card}>
          <h2 className="mb-3 text-[17px] font-extrabold">Your details</h2>
          <dl className="grid gap-2.5 text-[15px]">
            <Row label="Name" value={profile?.full_name} />
            <Row label="Mobile number" value={profile?.phone} />
            <Row label="Email" value={email} />
            <Row label="Address" value={profile?.address} />
          </dl>
        </section>

        <section className={`${card} py-1`}>
          <LocationRow />
          <Link href="/orders" className="flex min-h-[52px] items-center gap-3 border-t border-line px-1 font-semibold">
            <Icon name="receipt" />
            <span>Order history</span>
            <Icon name="chev" className="ml-auto h-5 w-5 text-[#77847B]" />
          </Link>
        </section>

        <LogoutButton />
      </div>
    </main>
  );
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="grid grid-cols-[112px_1fr] gap-2.5">
      <dt className="pt-px text-[13.5px] font-semibold text-[#77847B]">{label}</dt>
      <dd className="min-w-0 font-semibold [overflow-wrap:anywhere]">
        {value || <span className="font-normal text-[#77847B]">Not set</span>}
      </dd>
    </div>
  );
}
