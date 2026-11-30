"use client";

import { useEffect, useRef } from "react";
import { Icon } from "@/components/icons";

// Panel that slides up from the bottom over a dark backdrop (prototype .sheet).
// Closes on the backdrop, the X button, or Escape. With a `footer` (e.g. Reset / Apply),
// the title and the footer stay put and only the content between them scrolls, so the
// footer never covers the content.
export function BottomSheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    panel.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[2000] flex items-end justify-center bg-ink/50"
      onClick={onClose}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`animate-rise max-h-[88dvh] w-full max-w-xl rounded-t-3xl bg-surface outline-none ${
          footer
            ? "flex flex-col overflow-hidden"
            : "overflow-auto px-[18px] pt-2.5 pb-[calc(20px+env(safe-area-inset-bottom))]"
        }`}
      >
        <div className={footer ? "flex-none px-[18px] pt-2.5" : ""}>
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-muted/40" aria-hidden="true" />
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 grid h-11 w-11 place-items-center rounded-full active:bg-line"
          >
            <Icon name="x" />
          </button>
        </div>
        </div>
        {footer ? (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[18px]">{children}</div>
            <div className="flex-none border-t border-line px-[18px] pt-3 pb-[calc(16px+env(safe-area-inset-bottom))]">
              {footer}
            </div>
          </>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
