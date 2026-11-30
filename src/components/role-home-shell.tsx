import type { ReactNode } from "react";
import { Brand } from "@/components/brand";

// Green header + content area, shared by the customer and vendor home screens
// until their tab bars arrive (Steps 5 and 7).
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
      <header className="rounded-b-[28px] bg-primary px-4 pt-5 pb-8 text-white">
        <Brand />
        <h1 className="mt-5 text-[27px] leading-tight font-extrabold tracking-tight">
          {heading}
        </h1>
        {subheading && <p className="mt-1 text-[15px] text-[#CFE4D5]">{subheading}</p>}
      </header>
      <div className="grid gap-4 px-4 py-5">{children}</div>
    </main>
  );
}

export function ShellLoading() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col" aria-busy="true">
      <header className="rounded-b-[28px] bg-primary px-4 pt-5 pb-8 text-white">
        <Brand />
        <div className="mt-5 h-8 w-48 animate-pulse rounded-lg bg-white/15" />
      </header>
      <div className="grid gap-4 px-4 py-5">
        <div className="h-24 animate-pulse rounded-[20px] bg-white" />
        <p className="text-center text-sm text-muted">Loading…</p>
      </div>
    </main>
  );
}
