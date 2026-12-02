import Link from "next/link";
import { Icon } from "@/components/icons";

// Step 18: "Privacy Notice" and "Delete my account" rows on both roles' Account pages.
// Step 19: "Photo credits" next to the Privacy Notice.
export function PrivacyLinks({ deleteHref }: { deleteHref: string }) {
  return (
    <section className="rounded-card bg-surface px-4 py-1 shadow-card" aria-label="Privacy">
      <Link href="/privacy" className="flex min-h-[52px] items-center gap-3 px-1 font-semibold">
        <Icon name="shield" />
        <span>Privacy Notice</span>
        <Icon name="chev" className="ml-auto h-5 w-5 text-muted" />
      </Link>
      <Link href="/credits" className="flex min-h-[52px] items-center gap-3 border-t border-line px-1 font-semibold">
        <Icon name="camera" />
        <span>Photo credits</span>
        <Icon name="chev" className="ml-auto h-5 w-5 text-muted" />
      </Link>
      <Link href={deleteHref} className="flex min-h-[52px] items-center gap-3 border-t border-line px-1 font-semibold">
        <Icon name="trash" />
        <span>Delete my account</span>
        <Icon name="chev" className="ml-auto h-5 w-5 text-muted" />
      </Link>
    </section>
  );
}
