import { FoodPhoto } from "@/components/food-photo";
import { TONE_CLASS, type Tone } from "@/lib/categories";

// A product photo, or (no photo) the emoji on a woven "bilao" tray on a soft colored
// tile, as in reference/prototype.html. Square; set the width with className.
export function FoodArt({
  emoji,
  tone,
  photoUrl,
  dim,
  className = "",
  round,
}: {
  emoji: string;
  tone: Tone;
  photoUrl?: string | null;
  dim?: boolean;
  className?: string;
  round?: boolean;
}) {
  const shape = round ? "rounded-full" : "rounded-btn";
  const tile = (
    <span
      aria-hidden="true"
      className={`art aspect-square flex-none ${shape} ${TONE_CLASS[tone]} ${dim ? "is-dim" : ""} ${className}`}
    >
      <Bilao emoji={emoji} />
    </span>
  );
  if (photoUrl) {
    return (
      <FoodPhoto
        src={photoUrl}
        fallback={tile}
        className={`aspect-square flex-none object-cover ${shape} ${dim ? "opacity-60 grayscale" : ""} ${className}`}
      />
    );
  }
  return tile;
}

// The woven tray with an emoji on a banana leaf (styles in globals.css). Default width is
// 80% of its parent; pass className to size it differently.
export function Bilao({ emoji, className = "" }: { emoji: string; className?: string }) {
  return (
    <span className={`bilao ${className}`} aria-hidden="true">
      <span className="leaf">
        <span className="food">{emoji}</span>
      </span>
    </span>
  );
}
