import Link from "next/link";
import { Brand } from "@/components/brand";

// Green header with the logo, and a white card for the form (login and sign-up).
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col">
      <header className="rounded-b-[28px] bg-primary px-4 pt-5 pb-16 text-white">
        <Link href="/" className="inline-flex min-h-11 items-center" aria-label="Klows home">
          <Brand />
        </Link>
      </header>
      <div className="-mt-11 px-4 pb-10">
        <div className="rounded-[20px] bg-white p-5 shadow-[0_10px_30px_rgba(11,59,40,.12)]">
          {children}
        </div>
      </div>
    </main>
  );
}
