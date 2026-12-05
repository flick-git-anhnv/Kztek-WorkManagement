"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, Loader2, Pencil, Trash2, X } from "lucide-react";
import { BULK_FIELD_PERMISSION, BULK_MAX_TASKS, type BulkField } from "@/lib/task-bulk";
import type { BoardProjectDto } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";
import { AnchoredPopover, anchorOf, type PopoverAnchor } from "./anchored-popover";
import { hasProjectPermission, type BulkEdit } from "./bulk-edit";
import { BULK_FIELDS, BulkFieldEditor, type BulkFieldContext } from "./bulk-field-editor";

const PERMISSION_TEXT: Record<string, string> = {
  "tasks.move_status": "đổi trạng thái",
  "tasks.edit": "sửa task",
  "tasks.assign": "giao việc",
};

/** Lý do không dùng được nút; null = dùng được. Có quyền ở một phần dự án vẫn cho bấm (phần còn lại bị bỏ qua). */
function disabledReason(field: BulkField | "delete", count: number, projects: BoardProjectDto[], busy: boolean): string | null {
  if (busy) return "Đang cập nhật…";
  if (count > BULK_MAX_TASKS) return `Tối đa ${BULK_MAX_TASKS} task mỗi lần — đang chọn ${count}`;
  if (field === "delete") return null;
  const permission = BULK_FIELD_PERMISSION[field];
  if (!projects.some((p) => hasProjectPermission(p, permission))) {
    return `Bạn không có quyền ${PERMISSION_TEXT[permission]} ở các dự án đã chọn`;
  }
  if ((field === "sprintId" || field === "labels") && projects.length > 1) {
    return `Chỉ đổi ${field === "labels" ? "Nhãn" : "Sprint"} khi các task cùng một dự án (đang chọn ${projects.length} dự án)`;
  }
  return null;
}

/** Thanh thao tác hàng loạt: nền navy ở cả 2 theme. Desktop dùng popover, mobile dùng bottom sheet. */
export function BulkActionBar({
  context,
  projects,
  hiddenCount,
  busy,
  canDelete,
  isDesktop,
  onPick,
  onDelete,
  onClear,
  onShowHidden,
  onDropHidden,
}: {
  context: BulkFieldContext;
  projects: BoardProjectDto[]; // các dự án có task đang chọn
  hiddenCount: number;
  busy: boolean;
  canDelete: boolean;
  isDesktop: boolean;
  onPick: (edit: BulkEdit) => void;
  onDelete: () => void;
  onClear: () => void;
  onShowHidden: () => void;
  onDropHidden: () => void;
}) {
  const [popover, setPopover] = useState<{ field: BulkField | "hidden"; anchor: PopoverAnchor } | null>(null);
  const [sheet, setSheet] = useState<BulkField | "menu" | null>(null);
  const count = context.tasks.length;
  const reasonOf = (field: BulkField | "delete") => disabledReason(field, count, projects, busy);
  const deleteReason = reasonOf("delete");

  function pick(edit: BulkEdit) {
    popover?.anchor.el.focus();
    setPopover(null);
    setSheet(null);
    onPick(edit);
  }

  const countChip = (
    <span className="flex items-center gap-2 text-xs font-semibold whitespace-nowrap" aria-live="polite">
      <span className="h-6 min-w-6 rounded-full bg-accent text-white text-[11px] font-bold px-1.5 flex items-center justify-center" aria-hidden="true">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : count}
      </span>
      {busy ? "Đang cập nhật…" : `Đã chọn ${count} task`}
    </span>
  );

  const hiddenOption = (label: string, run: () => void) => (
    <button
      type="button"
      data-option
      onClick={() => {
        setPopover(null);
        run();
      }}
      className="h-8 max-md:h-11 w-full px-2 rounded-lg text-xs text-left hover:bg-surface-2 cursor-pointer"
    >
      {label}
    </button>
  );

  const hiddenButton = hiddenCount > 0 && (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(e) => setPopover(popover?.field === "hidden" ? null : { field: "hidden", anchor: anchorOf(e.currentTarget) })}
      className="text-xs text-kz-peach underline underline-offset-2 whitespace-nowrap cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kz-peach"
    >
      {hiddenCount} đang bị ẩn
    </button>
  );

  const deleteButton = canDelete && (
    <Tooltip content={deleteReason ?? ""}>
      <button
        type="button"
        aria-disabled={!!deleteReason}
        aria-label={`Xóa ${count} task`}
        onClick={() => !deleteReason && onDelete()}
        className={cn(
          "h-8 max-md:h-11 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-kz-orange/70 text-kz-peach focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kz-peach",
          deleteReason ? "opacity-40 cursor-not-allowed" : "hover:bg-accent hover:text-white cursor-pointer"
        )}
      >
        <Trash2 className="h-3.5 w-3.5" />
        Xóa
      </button>
    </Tooltip>
  );

  const clearButton = (
    <button
      type="button"
      onClick={onClear}
      aria-label="Bỏ chọn (Esc)"
      title="Bỏ chọn (Esc)"
      className="h-8 w-8 max-md:h-11 max-md:w-11 shrink-0 rounded-lg flex items-center justify-center text-white/90 hover:bg-white/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kz-peach"
    >
      <X className="h-4 w-4" />
    </button>
  );

  return (
    <>
      <div className="flex justify-center">
        <div
          role="toolbar"
          aria-label="Thao tác hàng loạt"
          className="w-full md:w-auto md:max-w-[1180px] animate-fade-in-up rounded-2xl bg-kz-navy text-white border border-white/10 shadow-2xl shadow-black/40 px-3 py-2 flex flex-wrap items-center gap-1.5"
        >
          {isDesktop ? (
            <>
              {countChip}
              {hiddenButton}
              <span className="h-5 w-px bg-white/15 mx-1" aria-hidden="true" />
              {BULK_FIELDS.map(({ id, label, icon: Icon }) => {
                const reason = reasonOf(id);
                const open = popover?.field === id;
                return (
                  <Tooltip key={id} content={reason ?? ""}>
                    <button
                      type="button"
                      aria-disabled={!!reason}
                      aria-haspopup="dialog"
                      aria-expanded={open}
                      aria-describedby={reason ? `bulk-reason-${id}` : undefined}
                      onClick={(e) => !reason && setPopover(open ? null : { field: id, anchor: anchorOf(e.currentTarget) })}
                      className={cn(
                        "h-8 px-2 rounded-lg text-xs font-semibold text-white/90 flex items-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kz-peach",
                        reason ? "opacity-40 cursor-not-allowed" : "hover:bg-white/10 cursor-pointer",
                        open && "bg-white/15"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5 text-kz-lavender" />
                      {label}
                      {reason && (
                        <span id={`bulk-reason-${id}`} className="sr-only">
                          {reason}
                        </span>
                      )}
                    </button>
                  </Tooltip>
                );
              })}
              {deleteButton && <span className="h-5 w-px bg-white/15 mx-1" aria-hidden="true" />}
              {deleteButton}
              {clearButton}
            </>
          ) : (
            <>
              {clearButton}
              {countChip}
              {hiddenButton}
              <button
                type="button"
                disabled={busy}
                onClick={() => setSheet("menu")}
                className="ml-auto h-11 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 bg-white/10 cursor-pointer disabled:opacity-40"
              >
                <Pencil className="h-3.5 w-3.5 text-kz-lavender" />
                Sửa
              </button>
              {deleteButton}
            </>
          )}
        </div>
      </div>

      {popover && (popover.field === "hidden" ? hiddenCount > 0 : !reasonOf(popover.field)) && (
        <AnchoredPopover
          key={popover.field}
          anchor={popover.anchor}
          side="top"
          label={popover.field === "hidden" ? "Task đã chọn đang bị ẩn" : `Chọn ${BULK_FIELDS.find((f) => f.id === popover.field)?.label}`}
          onClose={() => setPopover(null)}
        >
          {popover.field === "hidden" ? (
            <>
              {hiddenOption("Hiện lại (xóa lọc, mở nhóm)", onShowHidden)}
              {hiddenOption("Bỏ chọn các task ẩn", onDropHidden)}
            </>
          ) : (
            <BulkFieldEditor field={popover.field} context={context} onPick={pick} />
          )}
        </AnchoredPopover>
      )}

      {/* Portal ra body: tổ tiên có transform làm lệch position fixed */}
      {sheet && !isDesktop && createPortal(
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSheet(null)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Sửa hàng loạt"
            className="relative bg-surface text-foreground border-t border-line rounded-t-2xl p-3 max-h-[80vh] overflow-y-auto shadow-2xl safe-bottom"
          >
            <div className="flex items-center justify-between pb-1">
              {sheet === "menu" ? (
                <span className="px-2 text-sm font-bold">Sửa {count} task</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setSheet("menu")}
                  className="h-11 pr-3 flex items-center gap-1 text-xs font-semibold text-kz-ink cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" /> Chọn trường khác
                </button>
              )}
              <button
                type="button"
                onClick={() => setSheet(null)}
                aria-label="Đóng"
                className="h-11 w-11 flex items-center justify-center text-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {sheet === "menu" ? (
              BULK_FIELDS.map(({ id, label, icon: Icon }) => {
                const reason = reasonOf(id);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-disabled={!!reason}
                    onClick={() => !reason && setSheet(id)}
                    className="min-h-12 w-full px-2 flex items-center gap-3 text-left text-sm border-b border-line last:border-b-0"
                  >
                    <Icon className={cn("h-4 w-4 text-kz-ink shrink-0", reason && "opacity-40")} />
                    <span>
                      <span className={cn("block", reason && "opacity-50")}>{label}</span>
                      {reason && <span className="block text-[11px] text-muted">{reason}</span>}
                    </span>
                  </button>
                );
              })
            ) : (
              <BulkFieldEditor key={sheet} field={sheet} context={context} onPick={pick} />
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
