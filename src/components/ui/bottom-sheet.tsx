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
  useScrollLock(open);

  // Escape closes; Tab stays inside the sheet.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "Tab" && panel.current) keepFocusInside(panel.current, e);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Focus the sheet when it opens and give focus back to what had it (the button that
  // opened the sheet) when it closes. Only on open/close, so a parent re-rendering with a
  // new onClose never moves the focus out of a text box in the sheet.
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus();
    return () => {
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="animate-fade-in fixed inset-0 z-[2000] flex items-end justify-center bg-ink/50"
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
            className="-mr-2 grid h-11 w-11 place-items-center rounded-full hover:bg-line active:bg-line"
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

// Stops the page behind a sheet (or a full-screen panel) from scrolling while it is open,
// so a swipe inside the sheet never scrolls the page under it. A count, so two open
// sheets don't unlock each other. scrollbar-gutter keeps the scrollbar's space on
// desktop, so the page doesn't jump sideways when its scrollbar goes away.
let locks = 0;
export function useScrollLock(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    if (locks++ === 0) {
      root.style.overflow = "hidden";
      root.style.scrollbarGutter = "stable";
    }
    return () => {
      if (--locks === 0) {
        root.style.overflow = "";
        root.style.scrollbarGutter = "";
      }
    };
  }, [on]);
}

// Tab from the last control goes to the first one (Shift+Tab the other way), so keyboard
// users stay in the open sheet instead of wandering into the page behind it.
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function keepFocusInside(box: HTMLElement, e: KeyboardEvent) {
  const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  const now = document.activeElement;
  if (e.shiftKey && (now === first || now === box)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (now === last || !box.contains(now))) {
    e.preventDefault();
    first.focus();
  }
}
