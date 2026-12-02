// Bottom action bar that sits just above the tab bar (prototype .actionbar): the main
// button of the cart, checkout and product pages. The page needs bottom padding (pb-[120px]).
export function ActionBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-[calc(63px+env(safe-area-inset-bottom))] z-[950] mx-auto max-w-(--app-w) border-t border-line bg-surface">
      <div className="mx-auto max-w-xl px-4 py-3">{children}</div>
    </div>
  );
}
