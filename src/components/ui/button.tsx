import type { ButtonHTMLAttributes } from "react";

const variants = {
  primary: "bg-accent text-ink",
  green: "bg-primary text-white",
  ghost: "bg-white text-primary shadow-[inset_0_0_0_1.5px_var(--color-primary)]",
} as const;

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof variants;
  block?: boolean;
};

// Button styles from the prototype (.btn): 50 px tall, rounded, bold.
export function Button({ variant = "primary", block, className = "", ...props }: Props) {
  return (
    <button
      {...props}
      className={`inline-flex min-h-[50px] items-center justify-center gap-2 rounded-[14px] px-5 text-base font-bold transition-transform active:scale-[.98] disabled:opacity-50 ${
        block ? "flex w-full" : ""
      } ${variants[variant]} ${className}`}
    />
  );
}
