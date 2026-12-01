import type { Metadata } from "next";
import { NotificationList } from "@/components/notifications/notification-list";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = { title: "Notifications · Klows" };

// The vendor's notifications (Step 15). The list itself comes from NotificationProvider
// (vendor layout), which keeps it live.
export default async function VendorNotificationsPage() {
  await requireRole("vendor");
  return <NotificationList fallback="/vendor" />;
}
