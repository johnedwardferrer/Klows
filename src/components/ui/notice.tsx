import type { ReactNode } from "react";

const tones = {
  error: "bg-error-soft text-error-ink",
  info: "bg-primary-soft text-primary-dark",
} as const;

// Message box for errors and information.
export function Notice({
  tone,
  children,
}: {
  tone: keyof typeof tones;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-btn px-3.5 py-3 text-[13.5px] leading-snug font-semibold ${tones[tone]}`}
    >
      {children}
    </div>
  );
}
