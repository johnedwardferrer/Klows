"use client";

import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";

// Sticky page title bar with an optional Back button (prototype .topbar).
// Back goes to the previous page, or to `fallback` when the page was opened directly.
export function TopBar({
  title,
  fallback,
  end,
}: {
  title: string;
  fallback?: string;
  end?: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <header className="sticky top-0 z-[900] flex min-h-[54px] items-center gap-1.5 border-b border-line bg-[rgba(242,245,240,.94)] px-2.5 py-1.5 backdrop-blur-md">
      {fallback && (
        <button
          type="button"
          aria-label="Back"
          onClick={() => {
            if (window.history.length > 1) router.back();
            else router.push(fallback);
          }}
          className="grid h-11 w-11 flex-none place-items-center rounded-full active:bg-[#E9ECE8]"
        >
          <Icon name="back" />
        </button>
      )}
      <h1 className={`min-w-0 flex-1 truncate text-lg font-extrabold ${fallback ? "" : "pl-1.5"}`}>
        {title}
      </h1>
      {end}
    </header>
  );
}
