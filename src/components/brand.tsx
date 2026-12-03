// Klows logo: the same mango "K" on an ube square as the app icon (src/app/icon.svg), so
// the tab icon and the logo in the app match. Colors come from the theme tokens.
export function Brand() {
  return (
    <div className="flex items-center gap-2 text-2xl font-bold tracking-tight text-primary">
      <svg viewBox="0 0 64 64" aria-hidden="true" className="h-[30px] w-[30px] flex-none">
        <rect width="64" height="64" rx="14" className="fill-primary" />
        <path d="M20 14h8v15l13-15h10L37 30l15 20H42L31.5 35.5 28 39.5V50h-8z" className="fill-accent" />
      </svg>
      klows
    </div>
  );
}
