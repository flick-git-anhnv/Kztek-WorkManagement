"use client";

import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Nút đã mở popover + vị trí của nút lúc bấm */
export type PopoverAnchor = { el: HTMLElement; rect: DOMRect };

export const anchorOf = (el: HTMLElement): PopoverAnchor => ({ el, rect: el.getBoundingClientRect() });

const MARGIN = 8;

/** ↑ / ↓ di chuyển giữa các mục có data-option */
export function handleOptionKeys(e: ReactKeyboardEvent<HTMLElement>) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const options = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-option]"));
  if (options.length === 0) return;
  e.preventDefault();
  const current = options.indexOf(document.activeElement as HTMLElement);
  const next = e.key === "ArrowDown" ? current + 1 : current <= 0 ? options.length - 1 : current - 1;
  options[next % options.length].focus();
}

/**
 * Popover gắn với 1 nút, portal ra body (toolbar cuộn ngang sẽ cắt mất phần tử absolute).
 * Đóng khi bấm ra ngoài hoặc Esc; Esc trả focus về nút và không làm bỏ chọn task.
 */
export function AnchoredPopover({
  anchor,
  side,
  label,
  width = 256,
  onClose,
  children,
}: {
  anchor: PopoverAnchor;
  side: "top" | "bottom";
  label: string;
  width?: number;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !anchor.el.contains(target)) onCloseRef.current();
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      anchor.el.focus();
      onCloseRef.current();
    }
    const handleResize = () => onCloseRef.current();
    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("resize", handleResize);
    ref.current?.querySelector<HTMLElement>("[data-autofocus], [data-option], input, button")?.focus();
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [anchor]);

  const { rect } = anchor;
  const left = Math.max(MARGIN, Math.min(rect.left, window.innerWidth - width - MARGIN));
  const position =
    side === "top"
      ? { bottom: window.innerHeight - rect.top + MARGIN, maxHeight: rect.top - 2 * MARGIN }
      : { top: rect.bottom + MARGIN, maxHeight: window.innerHeight - rect.bottom - 2 * MARGIN };

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      onKeyDown={handleOptionKeys}
      style={{ left, width, ...position }}
      className="fixed z-50 overflow-y-auto rounded-xl border border-line bg-surface text-foreground shadow-2xl p-1.5"
    >
      {children}
    </div>,
    document.body
  );
}
