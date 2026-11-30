import type { ReactNode } from "react";
import { Brand } from "@/components/brand";

// White header + content area, shared by the vendor home screen until its tab bar
// arrives (Step 7).
export function RoleHomeShell({
  heading,
  subheading,
  children,
}: {
  heading: string;
  subheading?: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col">
      <header className="border-b border-line bg-surface px-4 pt-4 pb-6">
        <Brand />
        <h1 className="mt-6 text-[26px] leading-tight font-bold tracking-tight">{heading}</h1>
        {subheading && <p className="mt-1 text-[15px] text-muted">{subheading}</p>}
      </header>
      <div className="grid gap-4 px-4 py-6">{children}</div>
    </main>
  );
}

export function ShellLoading() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col" aria-busy="true">
      <header className="border-b border-line bg-surface px-4 pt-4 pb-6">
        <Brand />
        <div className="mt-6 h-8 w-48 animate-pulse rounded-lg bg-line" />
      </header>
      <div className="grid gap-4 px-4 py-6">
        <div className="h-24 animate-pulse rounded-card bg-surface shadow-card" />
        <p className="text-center text-sm text-muted">Loading…</p>
      </div>
    </main>
  );
}
