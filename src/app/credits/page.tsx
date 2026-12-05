import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { creditLine, creditRows } from "@/lib/photo-credits";

export const metadata: Metadata = { title: "Photo credits · Klows" };

// Step 19: credits for the food photos on the seeded demo stores (seed/photos/credits.json).
// Open to everyone, like the Privacy Notice (src/lib/auth/roles.ts).

const linkClass = "inline-flex min-h-11 items-center font-semibold text-primary underline";

export default function CreditsPage() {
  const rows = creditRows();
  const ownCount = rows.filter((r) => r.license === "Own photo").length;
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col">
      <header className="border-b border-line bg-surface px-4 py-2">
        <Link href="/" className="inline-flex min-h-11 items-center" aria-label="Klows home">
          <Brand />
        </Link>
      </header>

      <div className="grid gap-4 px-4 pt-6 pb-10">
        <div>
          <h1 className="text-[26px] leading-tight font-bold tracking-tight">Photo credits</h1>
          <p className="mt-3 text-[15px] leading-relaxed">
            The food photos on the demo stores show each dish or a similar one; they are not photos of
            food from those stores (the demo stores are made up).{" "}
            {ownCount < rows.length
              ? "They come from Wikimedia Commons and Pexels, under the licences below."
              : ""}
          </p>
          <p className="mt-2 text-[15px] leading-relaxed">
            Changes: each photo was resized, and the app crops it to a square. Photos under a CC BY-SA
            licence stay under that licence. Photos that vendors add themselves are theirs.
          </p>
        </div>

        <ul className="grid gap-3" aria-label="Photos">
          {rows.map((r) => (
            <li key={r.file} className="rounded-card bg-surface px-4 py-3 shadow-card">
              <p className="font-bold">{r.dishes.join(" · ")}</p>
              <p className="mt-0.5 text-[14px] break-words text-muted">
                {r.source ? `“${r.title.replace(/\.(jpe?g|png)$/i, "")}” ` : ""}
                {creditLine(r)}
              </p>
              <p className="flex flex-wrap gap-x-5 text-[14px]">
                {r.source && (
                  <a href={r.source} className={linkClass} rel="noopener noreferrer">
                    Original photo
                  </a>
                )}
                {r.license_url ? (
                  <a href={r.license_url} className={linkClass} rel="noopener noreferrer">
                    {r.license}
                  </a>
                ) : (
                  <span className="inline-flex min-h-11 items-center font-semibold">{r.license}</span>
                )}
              </p>
            </li>
          ))}
        </ul>

        <p className="text-center text-sm">
          <Link href="/privacy" className={linkClass}>
            Privacy Notice
          </Link>
        </p>
      </div>
    </main>
  );
}
