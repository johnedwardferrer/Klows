import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = { title: "Page not found · Klows" };

// Unknown URLs (and notFound()). "/" sends a logged-in user on to their own home.
// Kept a Server Component: Next sends the root not-found with every page.
export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-xl">
      <header className="border-b border-line bg-surface px-4 py-2">
        <Link href="/" className="inline-flex min-h-11 items-center" aria-label="Klows home">
          <Brand />
        </Link>
      </header>
      <EmptyState
        emoji="🧭"
        tone="sky"
        title="We couldn't find that page"
        actions={
          <Link href="/" className={buttonClass()}>
            Go to Klows
          </Link>
        }
      >
        The link may be wrong, or the page was moved.
      </EmptyState>
    </main>
  );
}
