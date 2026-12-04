"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, X, XCircle } from "lucide-react";

export type BulkToast = {
  id: number;
  tone: "ok" | "error";
  message: string;
  seconds: number | null; // null = không tự đóng
  action?: { label: string; run: () => void };
};

/**
 * Thông báo kết quả kèm nút Hoàn tác / Thử lại. Dừng đếm khi rê chuột hoặc focus để người dùng kịp bấm.
 * Hiện ngay phía trên thanh thao tác (phần tử cha có position: relative). Nơi dùng đặt key = toast.id để đếm lại từ đầu cho mỗi thông báo.
 */
export function BulkResultToast({ toast, onClose }: { toast: BulkToast; onClose: () => void }) {
  const { seconds, action } = toast;
  const [left, setLeft] = useState(seconds ?? 0);
  const [paused, setPaused] = useState(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (seconds === null || paused) return;
    const timer = setTimeout(() => (left <= 1 ? onCloseRef.current() : setLeft(left - 1)), 1000);
    return () => clearTimeout(timer);
  }, [seconds, paused, left]);

  const countdown = !!action && seconds !== null;
  const Icon = toast.tone === "ok" ? CheckCircle2 : XCircle;

  return (
    <div className="absolute inset-x-0 bottom-full mb-2 flex justify-center px-3 pointer-events-none">
      <div
        role={toast.tone === "ok" ? "status" : "alert"}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        className="pointer-events-auto relative overflow-hidden max-w-2xl rounded-xl border border-line bg-surface text-foreground shadow-2xl px-3 py-2 text-xs flex items-center gap-2 animate-fade-in-up"
      >
        <Icon className={toast.tone === "ok" ? "h-4 w-4 shrink-0 text-kz-ink" : "h-4 w-4 shrink-0 text-accent"} />
        <span>{toast.message}</span>
        {action && (
          <button
            type="button"
            onClick={action.run}
            className="shrink-0 min-h-8 max-md:min-h-11 px-1 text-accent font-bold hover:underline cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {action.label}
            {countdown && <span aria-hidden="true"> ({left})</span>}
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="h-8 w-8 shrink-0 rounded-md flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-2 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        {countdown && (
          <span
            aria-hidden="true"
            className="absolute bottom-0 left-0 h-0.5 bg-accent transition-[width] duration-1000 ease-linear"
            style={{ width: `${(left / seconds) * 100}%` }}
          />
        )}
      </div>
    </div>
  );
}
