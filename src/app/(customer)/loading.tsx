// Shown while a customer page loads on the server (storefront, product, account...).
export default function CustomerLoading() {
  return (
    <main aria-busy="true">
      <div className="sticky top-0 flex min-h-[54px] items-center border-b border-line bg-bg px-4">
        <div className="h-5 w-40 animate-pulse rounded-md bg-white" />
      </div>
      <div className="grid gap-3.5 px-4 pt-4">
        <div className="h-[136px] animate-pulse rounded-[20px] bg-white" />
        <div className="h-20 animate-pulse rounded-[20px] bg-white" />
        <div className="h-20 animate-pulse rounded-[20px] bg-white" />
        <p className="text-center text-sm text-muted">Loading…</p>
      </div>
    </main>
  );
}
