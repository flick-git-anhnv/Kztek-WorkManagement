"use client";

import { useMemo, useState } from "react";
import { Dropdown } from "primereact/dropdown";
import { Columns3, RotateCcw } from "lucide-react";
import type { ListGroupBy } from "@/components/board/board-toolbar";
import { useLocalStorageRaw, useMediaQuery, writeLocalStorage } from "@/lib/client-store";
import { AnchoredPopover, anchorOf, type PopoverAnchor } from "./anchored-popover";
import { LIST_COLUMNS, type ListColumnId } from "./list-model";

// Tùy chọn hiển thị của Danh sách (nhóm theo, ẩn/hiện cột) — nhớ theo từng người dùng.

const GROUP_OPTIONS: { label: string; value: ListGroupBy }[] = [
  { label: "Không nhóm", value: "NONE" },
  { label: "Trạng thái", value: "STATUS" },
  { label: "Sprint", value: "SPRINT" },
  { label: "Người thực hiện", value: "ASSIGNEE" },
  { label: "Dự án", value: "PROJECT" },
];

// Màn hình hẹp hơn xl: mặc định ẩn bớt cột ít dùng
const NARROW_HIDDEN: ListColumnId[] = ["labels", "updatedAt"];

export function useListSettings(userId: string, isMulti: boolean) {
  const groupKey = `kz.board.list.groupBy.${userId}`;
  const columnsKey = `kz.board.list.hiddenColumns.${userId}`;
  const groupRaw = useLocalStorageRaw(groupKey);
  const hiddenRaw = useLocalStorageRaw(columnsKey);
  const isWide = useMediaQuery("(min-width: 1280px)");

  const stored = GROUP_OPTIONS.find((o) => o.value === groupRaw)?.value ?? "STATUS";
  // Nhóm theo dự án chỉ có nghĩa khi xem nhiều dự án
  const groupBy: ListGroupBy = stored === "PROJECT" && !isMulti ? "STATUS" : stored;

  const hiddenColumns = useMemo<ListColumnId[]>(
    () =>
      hiddenRaw === null
        ? isWide
          ? []
          : NARROW_HIDDEN
        : LIST_COLUMNS.map((c) => c.id).filter((id) => hiddenRaw.split(",").includes(id)),
    [hiddenRaw, isWide]
  );
  const columns = useMemo(
    () => LIST_COLUMNS.filter((c) => !hiddenColumns.includes(c.id) && (c.id !== "project" || isMulti)),
    [hiddenColumns, isMulti]
  );

  return {
    groupBy,
    setGroupBy: (value: ListGroupBy) => writeLocalStorage(groupKey, value),
    hiddenColumns,
    setHiddenColumns: (ids: ListColumnId[] | null) => writeLocalStorage(columnsKey, ids && ids.join(",")),
    columns,
  };
}

export function GroupBySelect({
  value,
  onChange,
  isMulti,
  className,
}: {
  value: ListGroupBy;
  onChange: (v: ListGroupBy) => void;
  isMulti: boolean;
  className: string;
}) {
  return (
    <Dropdown
      value={value}
      options={GROUP_OPTIONS.filter((o) => isMulti || o.value !== "PROJECT")}
      valueTemplate={(o: { label: string } | null) => <span>Nhóm: {o?.label}</span>}
      onChange={(e) => onChange(e.value)}
      ariaLabel="Nhóm theo"
      className={className}
    />
  );
}

export function ColumnSettings({
  hidden,
  onChange,
  isMulti,
}: {
  hidden: ListColumnId[];
  onChange: (ids: ListColumnId[] | null) => void; // null = khôi phục mặc định
  isMulti: boolean;
}) {
  const [anchor, setAnchor] = useState<PopoverAnchor | null>(null);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : anchorOf(e.currentTarget))}
        className="h-8.5 sm:h-9 px-2.5 rounded-xl border border-line bg-surface text-xs font-semibold text-muted hover:text-foreground hover:bg-surface-2 flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Columns3 className="h-3.5 w-3.5" />
        Cột
      </button>
      {anchor && (
        <AnchoredPopover anchor={anchor} side="bottom" label="Ẩn hiện cột" width={224} onClose={() => setAnchor(null)}>
          {LIST_COLUMNS.filter((c) => isMulti || c.id !== "project").map((c) => (
            <label key={c.id} className="h-8 px-2 rounded-lg text-xs flex items-center gap-2 hover:bg-surface-2 cursor-pointer">
              <input
                type="checkbox"
                data-option
                checked={!hidden.includes(c.id)}
                onChange={() => onChange(hidden.includes(c.id) ? hidden.filter((id) => id !== c.id) : [...hidden, c.id])}
                className="h-4 w-4 rounded accent-[#F05922] cursor-pointer"
              />
              {c.label}
            </label>
          ))}
          <button
            type="button"
            data-option
            onClick={() => onChange(null)}
            className="mt-1 h-8 w-full px-2 rounded-lg text-xs font-semibold text-kz-ink flex items-center gap-2 hover:bg-surface-2 cursor-pointer border-t border-line"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Khôi phục mặc định
          </button>
        </AnchoredPopover>
      )}
    </>
  );
}
