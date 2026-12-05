"use client";

import { useCallback, useRef, useState } from "react";

/**
 * Lựa chọn nhiều task. Chỉ giữ id: task bị xóa / mất quyền tự rời lựa chọn vì nơi dùng luôn lọc theo dữ liệu hiện có.
 * @param visibleIds task đang hiển thị theo đúng thứ tự (không tính nhóm thu gọn) — để Shift + bấm chọn cả đoạn
 */
export function useTaskSelection(visibleIds: string[]) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const anchorRef = useRef<string | null>(null);

  const setMany = useCallback((ids: string[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  function toggle(id: string, range = false) {
    const from = range && anchorRef.current ? visibleIds.indexOf(anchorRef.current) : -1;
    const to = visibleIds.indexOf(id);
    const ids = from >= 0 && to >= 0 ? visibleIds.slice(Math.min(from, to), Math.max(from, to) + 1) : [id];
    setMany(ids, !selected.has(id));
    anchorRef.current = id;
  }

  const clear = useCallback(() => {
    setSelected(new Set());
    anchorRef.current = null;
  }, []);

  return { selected, toggle, setMany, clear };
}
