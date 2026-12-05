"use client";

import { useEffect, useId, useRef } from "react";
import { FolderKanban, X, type LucideIcon } from "lucide-react";

/**
 * Hộp chọn dự án đích khi Board xem nhiều dự án (Tạo task, Import…).
 * Tách từ board-view, giữ nguyên giao diện cũ; bổ sung role="dialog", Esc để đóng, nút X có aria-label.
 */
export function ProjectChooserDialog({
  open,
  title,
  icon: Icon = FolderKanban,
  projects,
  onPick,
  onClose,
}: {
  open: boolean;
  title: string;
  icon?: LucideIcon;
  projects: { id: string; key: string; name: string }[];
  onPick: (projectId: string) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const listRef = useRef<HTMLDivElement | null>(null);
  // Giữ onClose mới nhất mà không chạy lại effect (tránh giật focus mỗi lần Board render lại)
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    // Focus vào dự án đầu tiên để chọn được bằng bàn phím
    listRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      opener?.focus?.(); // trả focus về nút đã mở
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-sm rounded-2xl border border-line bg-surface p-3 shadow-2xl animate-fade-in-up space-y-2"
      >
        <div className="flex items-center justify-between px-1">
          <h3 id={titleId} className="text-sm font-bold text-foreground flex items-center gap-1.5">
            <Icon className="h-4 w-4 text-accent" />
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="h-7 w-7 rounded-lg flex items-center justify-center text-muted hover:bg-surface-2 hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div ref={listRef} className="space-y-1 max-h-72 overflow-y-auto">
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onPick(p.id)}
              className="flex w-full items-center gap-2.5 rounded-xl border border-transparent px-2.5 py-2 text-left hover:bg-surface-2 hover:border-line transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-mono font-bold bg-surface-3 border border-line-strong text-muted-light">
                {p.key}
              </span>
              <span className="truncate text-xs font-semibold text-foreground group-hover:text-accent transition-colors">
                {p.name}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
