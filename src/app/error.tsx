"use client"; // Error boundaries must be Client Components.

import Link from "next/link";
import { useEffect } from "react";
import { Brand } from "@/components/brand";
import { Button, buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

// Last-resort screen for an unexpected crash on any page. Pages handle the errors they
// expect themselves ("We couldn't load ..." with Try again); this replaces Next's plain
// "Application error" screen. retry() loads the page again from the server.
export default function ErrorScreen({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error("Unexpected error:", error);
  }, [error]);

  return (
    <main className="mx-auto w-full max-w-xl">
      <header className="border-b border-line bg-surface px-4 py-2">
        <Link href="/" className="inline-flex min-h-11 items-center" aria-label="Klows home">
          <Brand />
        </Link>
      </header>
      <EmptyState
        emoji="⚠️"
        tone="peach"
        title="Something went wrong"
        actions={
          <>
            <Button onClick={() => retry()}>Try again</Button>
            <Link href="/" className={buttonClass("secondary")}>
              Go home
            </Link>
          </>
        }
      >
        Check your connection and try again.
      </EmptyState>
    </main>
  );
}
