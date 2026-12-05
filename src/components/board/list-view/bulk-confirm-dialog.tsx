"use client";

import { useId, useState, type ReactNode } from "react";
import { Dialog } from "primereact/dialog";
import { AlertTriangle, Ban, CheckCircle2, ChevronDown, Equal, Info, Loader2, Trash2, X } from "lucide-react";
import { BULK_SKIP_LABEL } from "@/lib/task-bulk";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { groupSkipped, type BulkPreview } from "./bulk-edit";

/** Hộp xác nhận sửa / xóa hàng loạt. Nơi dùng đặt key mới cho mỗi lần mở (ô gõ số luôn trống). */
export function BulkConfirmDialog({
  open,
  mode,
  summary,
  preview,
  applyKeys,
  unchangedKeys,
  hiddenKeys,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  mode: "edit" | "delete";
  summary: string;
  preview: BulkPreview;
  applyKeys: string[];
  unchangedKeys: string[];
  hiddenKeys: string[];
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const count = preview.apply.length;
  const isDelete = mode === "delete";
  const ready = count > 0 && !busy && (!isDelete || typed.trim() === String(count));

  return (
    <Dialog
      visible={open}
      onHide={() => !busy && onCancel()}
      closable={!busy} // PrimeReact chỉ nhận Esc khi closable = true
      showHeader={false}
      closeOnEscape
      dismissableMask={!busy}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      aria-busy={busy}
      className="w-[94vw] max-w-md rounded-2xl border border-line bg-surface p-0 shadow-2xl overflow-hidden"
      // globals.css đặt padding !important cho .p-dialog .p-dialog-content -> cần selector mạnh hơn
      contentClassName="[&.p-dialog-content.p-dialog-content]:!p-0 bg-surface"
    >
      <form
        className="text-foreground"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onConfirm();
        }}
      >
        <div className="flex items-center gap-3 border-b border-line bg-surface-2 px-4 py-3">
          {isDelete && (
            <span className="h-10 w-10 shrink-0 rounded-full bg-accent-subtle text-accent flex items-center justify-center">
              <Trash2 className="h-5 w-5" />
            </span>
          )}
          <h3 id={`${id}-title`} className="text-sm font-bold flex-1">
            {isDelete ? `Xóa vĩnh viễn ${count} task?` : "Xác nhận thay đổi"}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Đóng"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-muted hover:bg-surface-3 hover:text-foreground cursor-pointer disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div id={`${id}-body`} className="px-4 py-3 space-y-2.5 text-xs max-h-[60vh] overflow-y-auto">
          {!isDelete && <div className="text-sm font-semibold">{summary}</div>}

          <CountRow
            icon={isDelete ? <Trash2 className="h-4 w-4 text-accent" /> : <CheckCircle2 className="h-4 w-4 text-kz-ink" />}
            label={isDelete ? "Sẽ xóa" : "Sẽ cập nhật"}
            count={count}
            keys={applyKeys}
            open={count <= 5}
          />
          {unchangedKeys.length > 0 && (
            <CountRow
              icon={<Equal className="h-4 w-4 text-muted" />}
              label="Không thay đổi (đã có giá trị này)"
              count={unchangedKeys.length}
              keys={unchangedKeys}
            />
          )}
          {groupSkipped(preview.skipped).map((g) => (
            <CountRow
              key={g.reason}
              icon={<Ban className="h-4 w-4" />}
              label={`Bỏ qua (${BULK_SKIP_LABEL[g.reason]})`}
              count={g.count}
              keys={g.keys}
              warn
              open
            />
          ))}
          {hiddenKeys.length > 0 && (
            <CountRow
              icon={<Info className="h-4 w-4 text-muted" />}
              label="Trong đó đang bị ẩn (bộ lọc hoặc nhóm thu gọn)"
              count={hiddenKeys.length}
              keys={hiddenKeys}
              open
            />
          )}

          {count === 0 ? (
            <div className="font-semibold">{isDelete ? "Không có task nào có thể xóa." : "Không có task nào cần thay đổi."}</div>
          ) : (
            isDelete && (
              <>
                <div className="rounded-xl border border-kz-peach/50 bg-kz-peach/20 p-3 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-kz-warn shrink-0 mt-0.5" />
                  <div>
                    Toàn bộ bình luận, subtask, file đính kèm và lịch sử của các task này sẽ bị xóa.{" "}
                    <strong>Thao tác này KHÔNG THỂ hoàn tác.</strong>
                  </div>
                </div>
                <div className="space-y-1">
                  <label id={`${id}-hint`} htmlFor={`${id}-count`} className="block">
                    Gõ <strong>{count}</strong> để xác nhận
                  </label>
                  <input
                    id={`${id}-count`}
                    data-pc-autofocus="true" // PrimeReact focus vào phần tử này khi mở
                    inputMode="numeric"
                    autoComplete="off"
                    value={typed}
                    disabled={busy}
                    onChange={(e) => setTyped(e.target.value)}
                    className="h-9 w-full rounded-lg border border-line bg-surface-2 px-3 text-sm text-foreground focus:outline-none focus:border-accent"
                  />
                </div>
              </>
            )
          )}
        </div>

        <div className="border-t border-line bg-surface-2 px-4 py-3 flex items-center justify-end gap-2">
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onCancel} className="rounded-xl text-xs">
            {count === 0 ? "Đóng" : "Hủy"}
          </Button>
          {count > 0 && (
            <Button type="submit" size="sm" data-pc-autofocus={!isDelete} disabled={!ready} className="rounded-xl text-xs font-bold">
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {busy ? (isDelete ? "Đang xóa…" : "Đang áp dụng…") : isDelete ? `Xóa ${count} task` : `Áp dụng cho ${count}`}
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

function CountRow({
  icon,
  label,
  count,
  keys = [],
  warn = false,
  open = false,
}: {
  icon: ReactNode;
  label: string;
  count: number;
  keys?: string[];
  warn?: boolean;
  open?: boolean;
}) {
  const tone = warn ? "text-kz-warn" : undefined;
  const row = (
    <span className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
      {icon}
      <span className="flex items-center gap-1">
        {label}
        {keys.length > 0 && <ChevronDown className="h-3 w-3 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />}
      </span>
      <span className="font-bold tabular-nums">{count}</span>
    </span>
  );
  if (keys.length === 0) return <div className={tone}>{row}</div>;
  return (
    <details open={open} className={cn("group", tone)}>
      <summary
        title="Xem mã task"
        className="cursor-pointer list-none rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {row}
      </summary>
      <div className="pl-6 pt-1 font-mono text-[11px] text-muted max-h-24 overflow-y-auto">{keys.join(" · ")}</div>
    </details>
  );
}
