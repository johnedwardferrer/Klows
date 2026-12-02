import { requireRole } from "@/lib/auth/require-role";

// Step 17: the small admin area (one admin account; not a full admin panel). No tab bar.
// Each page also calls requireRole("admin") itself; every action is a database function
// that checks the admin role inside.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireRole("admin");
  return <div className="mx-auto flex w-full max-w-xl flex-1 flex-col pb-8">{children}</div>;
}
