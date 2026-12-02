"use server";

import { requireRole } from "@/lib/auth/require-role";
import { submitReportWith, type ReportResult } from "@/lib/reports-server";

// Customer writes shared by several screens. (Feature actions live next to their pages:
// checkout/, orders/, account/.)

// Step 17: report a store (storefront) or the customer's own order (order page).
// submit_report() and RLS decide what may be reported.
export async function submitReport(input: unknown): Promise<ReportResult> {
  const { supabase } = await requireRole("customer");
  return submitReportWith(supabase, input);
}
