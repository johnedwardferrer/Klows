import type { Metadata } from "next";
import { NotificationList } from "@/components/notifications/notification-list";
import { requireRole } from "@/lib/auth/require-role";

export const metadata: Metadata = { title: "Notifications · Klows" };

// The customer's notifications (Step 15). The list itself comes from NotificationProvider
// (customer layout), which keeps it live.
export default async function NotificationsPage() {
  await requireRole("customer");
  return <NotificationList fallback="/home" />;
}
