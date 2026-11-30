// Shown while a customer page loads on the server (storefront, product, account...).
export default function CustomerLoading() {
  return (
    <main aria-busy="true">
      <div className="sticky top-0 flex min-h-[54px] items-center border-b border-line bg-surface px-4">
        <div className="h-5 w-40 animate-pulse rounded-md bg-line" />
      </div>
      <div className="grid gap-4 px-4 pt-5">
        <div className="h-[136px] animate-pulse rounded-card bg-surface shadow-card" />
        <div className="h-20 animate-pulse rounded-card bg-surface shadow-card" />
        <div className="h-20 animate-pulse rounded-card bg-surface shadow-card" />
        <p className="text-center text-sm text-muted">Loading…</p>
      </div>
    </main>
  );
}
