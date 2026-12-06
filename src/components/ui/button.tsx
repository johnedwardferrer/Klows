import type { ButtonHTMLAttributes } from "react";

const variants = {
  // Main action: ube with white text.
  // Soft ube gradient and shadow (Klows look); pressed = the darker ube.
  primary: "bg-primary bg-linear-to-b from-primary to-primary-dark text-white shadow-btn hover:brightness-110 active:from-primary-dark",
  // Second action: white with an ube outline.
  secondary: "bg-surface text-primary ring-[1.5px] ring-primary ring-inset hover:bg-primary-soft",
  // Quiet action: grey fill.
  neutral: "bg-line text-ink hover:brightness-95",
} as const;

export type ButtonVariant = keyof typeof variants;

// Hover styles only apply with a mouse (Tailwind v4 wraps hover: in @media (hover: hover)),
// so phones never get a stuck hover color after a tap.
// Classes for a button-looking element, so <Link>s can look like buttons too.
// 50 px tall (touch target >= 44 px), 12 px corners, bold.
export function buttonClass(variant: ButtonVariant = "primary", extra = "") {
  return `inline-flex min-h-[50px] items-center justify-center gap-2 rounded-btn px-5 text-base font-bold transition active:scale-[.98] disabled:opacity-50 disabled:hover:brightness-100 ${variants[variant]} ${extra}`;
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  block?: boolean;
};

export function Button({ variant = "primary", block, className = "", ...props }: Props) {
  return <button {...props} className={buttonClass(variant, `${block ? "flex w-full" : ""} ${className}`)} />;
}
