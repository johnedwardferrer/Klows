import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { requireRole } from "@/lib/auth/require-role";
import { shortTime, type HoursRange } from "@/lib/vendor-store";
import { getMyStore } from "../my-store";
import { StoreSettings } from "./store-settings";

export const metadata: Metadata = { title: "Store · Klows" };

// Store settings: open switch, daily order limit, opening hours, details, location.
export default async function VendorStorePage() {
  const { supabase } = await requireRole("vendor");

  let hours: HoursRange[];
  try {
    const store = await getMyStore(supabase);
    if (!store) return null; // the layout shows "Set up your store"
    const { data, error } = await supabase
      .from("operating_hours")
      .select("day_of_week, opens, closes")
      .eq("vendor_id", store.id)
      .order("day_of_week")
      .order("opens");
    if (error) throw new Error(error.message);
    hours = (data ?? []).map((h) => ({
      day_of_week: Number(h.day_of_week),
      opens: shortTime(String(h.opens)),
      closes: shortTime(String(h.closes)),
    }));
  } catch (err) {
    console.error("Loading the store settings failed:", err);
    return (
      <main>
        <EmptyState
          emoji="⚠️"
          tone="peach"
          title="We couldn't load your store settings"
          actions={
            <Link href="/vendor/store" className={buttonClass()}>
              Try again
            </Link>
          }
        >
          Check your connection and try again.
        </EmptyState>
      </main>
    );
  }

  return <StoreSettings initialHours={hours} />;
}
