import type { Metadata } from "next";
import { LogoutButton } from "@/components/logout-button";
import { RoleHomeShell } from "@/components/role-home-shell";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = { title: "Home · Klows" };

// Customer home. Placeholder until Step 5 (nearby vendors, search, tab bar).
export default async function CustomerHomePage() {
  const { supabase, userId } = await requireRole("customer");
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", userId)
    .maybeSingle();

  const firstName = profile?.full_name?.split(" ")[0] || "there";

  return (
    <RoleHomeShell heading={`Hi, ${firstName}!`} subheading="What are you craving today?">
      <section className="rounded-[20px] border border-line bg-white p-5 text-center">
        <p className="text-3xl" aria-hidden="true">
          🍲
        </p>
        <h2 className="mt-2 text-lg font-extrabold">Vendors near you are coming soon</h2>
        <p className="mt-1 text-sm text-muted">
          You&apos;re logged in as a customer. Browsing and ordering come next.
        </p>
      </section>
      <LogoutButton />
    </RoleHomeShell>
  );
}
