import { Icon } from "@/components/icons";

// Loading placeholders for the loading.tsx files: grey shapes laid out like the page that
// is coming, so nothing jumps when it arrives. Screen readers hear "Loading…" once.

// One grey placeholder shape. Size it with className (h-*, w-*, rounded-*). Its own
// rounded-* replaces the default (two rounded-* classes would fight over the CSS order).
export function Bone({ className = "" }: { className?: string }) {
  const radius = /(^|\s)rounded-/.test(className) ? "" : "rounded-md";
  return <span aria-hidden="true" className={`block animate-pulse bg-line ${radius} ${className}`} />;
}

export function SkeletonPage({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <main aria-busy="true" className={className}>
      <span role="status" className="sr-only">
        Loading…
      </span>
      {children}
    </main>
  );
}

// The page's title bar (same size as TopBar). With a title, the real words show at once.
export function SkeletonTopBar({ title, back }: { title?: string; back?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="sticky top-0 z-[900] flex min-h-[54px] items-center gap-1.5 border-b border-line bg-surface/95 px-2.5 py-1.5"
    >
      {back && (
        <span className="grid h-11 w-11 flex-none place-items-center text-muted">
          <Icon name="back" />
        </span>
      )}
      {title ? (
        <span className={`text-lg font-bold ${back ? "" : "pl-1.5"}`}>{title}</span>
      ) : (
        <Bone className={`h-5 w-40 ${back ? "" : "ml-1.5"}`} />
      )}
    </div>
  );
}

// A white card like the pages' cards.
export function SkeletonCard({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return <div className={`rounded-card bg-surface p-4 shadow-card ${className}`}>{children}</div>;
}

// A few lines of text: the last one shorter, like a real paragraph.
export function SkeletonLines({ lines = 2, className = "" }: { lines?: number; className?: string }) {
  return (
    <span className={`grid gap-2 ${className}`}>
      {Array.from({ length: lines }, (_, i) => (
        <Bone key={i} className={`h-3.5 ${i === lines - 1 ? "w-2/3" : "w-full"}`} />
      ))}
    </span>
  );
}

// The generic page placeholder: a title bar and three cards. Used where a page has no
// loading screen of its own.
export function GenericSkeleton({ back }: { back?: boolean }) {
  return (
    <SkeletonPage>
      <SkeletonTopBar back={back} />
      <div className="grid gap-4 px-4 pt-5">
        <SkeletonCard>
          <Bone className="h-5 w-1/2" />
          <SkeletonLines lines={3} className="mt-4" />
        </SkeletonCard>
        <SkeletonCard>
          <Bone className="h-4 w-1/3" />
          <SkeletonLines className="mt-3" />
        </SkeletonCard>
        <SkeletonCard>
          <Bone className="h-4 w-2/5" />
          <SkeletonLines className="mt-3" />
        </SkeletonCard>
      </div>
    </SkeletonPage>
  );
}
