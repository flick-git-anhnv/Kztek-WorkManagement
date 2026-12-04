import * as React from "react";
import { AlertTriangle, CheckCircle2, Copy, RefreshCcw, XCircle, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Nhãn trạng thái dùng chung (Import, Danh sách): màu theo bảng KZTEK, tự đổi theo theme
 * qua class .kz-badge-* trong globals.css. Luôn kèm icon + chữ (không truyền đạt chỉ bằng màu).
 */
export type StatusPillTone = "ok" | "reuse" | "warn" | "dup" | "error";

const TONE_ICON: Record<StatusPillTone, LucideIcon> = {
  ok: CheckCircle2,
  reuse: RefreshCcw,
  warn: AlertTriangle,
  dup: Copy,
  error: XCircle,
};

export function StatusPill({
  tone,
  icon,
  children,
  className,
  title,
}: {
  tone: StatusPillTone;
  icon?: LucideIcon | null; // null = không hiện icon
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  const Icon = icon === undefined ? TONE_ICON[tone] : icon;
  return (
    <span className={cn("kz-badge", `kz-badge-${tone}`, className)} title={title}>
      {Icon && <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />}
      {children}
    </span>
  );
}
