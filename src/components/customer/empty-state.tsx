import { FoodArt } from "@/components/food-art";
import type { Tone } from "@/lib/categories";

// Centered picture, title, text and optional actions (prototype .empty).
export function EmptyState({
  emoji,
  tone = "mint",
  title,
  children,
  actions,
}: {
  emoji: string;
  tone?: Tone;
  title: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="px-7 py-11 text-center">
      <FoodArt emoji={emoji} tone={tone} round className="mx-auto mb-[18px] w-[132px]" />
      <h2 className="mb-1.5 text-xl font-bold tracking-tight">{title}</h2>
      {children && <div className="mb-[18px] text-muted">{children}</div>}
      {actions && <div className="mx-auto grid max-w-xs gap-2.5">{actions}</div>}
    </div>
  );
}
