import Link from "next/link";
import { Brand } from "@/components/brand";

// White header with the logo, and a white card for the form (login and sign-up).
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col">
      <header className="border-b border-line bg-surface px-4 py-2">
        <Link href="/" className="inline-flex min-h-11 items-center" aria-label="Klows home">
          <Brand />
        </Link>
      </header>
      <div className="px-4 pt-6 pb-10">
        <div className="rounded-card bg-surface p-5 shadow-card">{children}</div>
      </div>
    </main>
  );
}
