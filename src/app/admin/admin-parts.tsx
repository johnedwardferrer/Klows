"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { logout } from "@/app/(auth)/actions";
import { Icon } from "@/components/icons";

// The admin screens' header: "Klows admin" and Log out (no tab bar).
export function AdminHeader({ title = "Klows admin" }: { title?: string }) {
  return (
    <header className="sticky top-0 z-[900] flex min-h-[54px] items-center gap-2 border-b border-line bg-surface/95 px-4 py-1.5 backdrop-blur-md">
      <span className="grid h-8 w-8 place-items-center rounded-full bg-primary-soft text-primary" aria-hidden="true">
        <Icon name="shield" className="h-[18px] w-[18px]" />
      </span>
      <h1 className="min-w-0 flex-1 truncate text-lg font-bold">{title}</h1>
      <form action={logout}>
        <button type="submit" className="-mr-2 min-h-11 rounded-btn px-3 text-sm font-semibold text-primary active:bg-line">
          Log out
        </button>
      </form>
    </header>
  );
}

// Reports come in while the admin looks: refresh the server page every 15 s and when the
// phone wakes up (no Realtime here; the list is small).
export function AutoRefresh({ seconds = 15 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && router.refresh();
    const timer = setInterval(tick, seconds * 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router, seconds]);
  return null;
}
