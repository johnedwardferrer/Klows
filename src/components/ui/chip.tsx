import type { ButtonHTMLAttributes } from "react";
import { Icon } from "@/components/icons";

// Rounded choice chip (categories, filter options). Selected = filled ube with a check, so
// it stands out from the white ones. Never wraps or shrinks, so the text is never cut off.
export function chipClass(on: boolean, extra = "") {
  const base =
    "inline-flex min-h-11 flex-none items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold whitespace-nowrap transition-colors";
  return `${base} ${on ? "bg-primary text-white hover:bg-primary-dark" : "bg-surface text-ink ring-1 ring-line ring-inset hover:ring-primary/40"} ${extra}`;
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean; check?: boolean };

export function Chip({ on, check = true, className = "", children, ...props }: Props) {
  return (
    <button type="button" aria-pressed={on} {...props} className={chipClass(on, className)}>
      {on && check && <Icon name="check" className="-ml-0.5 h-4 w-4" />}
      {children}
    </button>
  );
}
