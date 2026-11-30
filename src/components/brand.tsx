// Klows logo mark and name, as in reference/prototype.html.
export function Brand() {
  return (
    <div className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
      <svg viewBox="0 0 32 32" aria-hidden="true" className="h-[30px] w-[30px]">
        <circle cx="16" cy="16" r="15" fill="#FFC533" />
        <circle cx="16" cy="16" r="9.5" fill="#12533A" />
        <path
          d="M9 20c5 1 10-2 14-8"
          stroke="#FFC533"
          strokeWidth="2.2"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
      klows
    </div>
  );
}
