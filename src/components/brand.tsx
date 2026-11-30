// Klows logo mark and name. Colors come from the theme tokens (globals.css).
export function Brand() {
  return (
    <div className="flex items-center gap-2 text-2xl font-bold tracking-tight text-primary">
      <svg viewBox="0 0 32 32" aria-hidden="true" className="h-[30px] w-[30px]">
        <circle cx="16" cy="16" r="15" className="fill-accent" />
        <circle cx="16" cy="16" r="9.5" className="fill-primary" />
        <path
          d="M9 20c5 1 10-2 14-8"
          className="stroke-accent"
          strokeWidth="2.2"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
      klows
    </div>
  );
}
