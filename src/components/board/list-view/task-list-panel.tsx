"use client";

import { useEffect, useMemo, useState } from "react";
import { FileSpreadsheet, ListTodo, Plus, SearchX, X } from "lucide-react";
import type { MultiBoardData, TaskDto, UserLite } from "@/lib/types";
import { BULK_DELETE_PERMISSION, type BulkDeleteResponse, type BulkUpdateResponse } from "@/lib/task-bulk";
import { useMediaQuery } from "@/lib/client-store";
import { Button } from "@/components/ui/button";
import type { ListGroupBy, SortBy, SortOrder } from "@/components/board/board-toolbar";
import { BulkActionBar } from "./bulk-action-bar";
import { BulkConfirmDialog } from "./bulk-confirm-dialog";
import {
  BULK_PERMISSIONS,
  hasProjectPermission,
  previewDelete,
  previewEdit,
  skippedText,
  taskKey,
  type BulkEdit,
  type BulkPreview,
} from "./bulk-edit";
import { BulkResultToast, type BulkToast } from "./bulk-result-toast";
import { groupListTasks, sortListTasks, type ListColumn } from "./list-model";
import { TaskListView } from "./task-list-view";
import { useTaskSelection } from "./use-task-selection";

const UNDO_SECONDS = 10;

// Thao tác đang chờ xác nhận — chụp lại danh sách task lúc bấm để số liệu đã xác nhận không đổi theo realtime
type PendingAction = {
  id: number;
  edit: BulkEdit | null; // null = xóa
  taskIds: string[];
  preview: BulkPreview;
  applyKeys: string[];
  unchangedKeys: string[];
  hiddenKeys: string[]; // đã chọn nhưng không nhìn thấy (bộ lọc hoặc nhóm thu gọn)
};

async function callBulkApi<T>(method: "PATCH" | "DELETE", body: unknown): Promise<T> {
  const res = await fetch("/api/tasks/bulk", {
    method,
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error ?? `Lỗi máy chủ (${res.status})`);
  return data as T;
}

const errorText = (err: unknown) =>
  err instanceof TypeError ? "Mất kết nối tới máy chủ" : err instanceof Error ? err.message : "Lỗi không xác định";

/** Chế độ Danh sách của Board: bảng + chọn nhiều + sửa / xóa hàng loạt + hoàn tác */
export function TaskListPanel({
  data,
  tasks,
  groupBy,
  columns,
  sortBy,
  sortOrder,
  onSortChange,
  onOpenTask,
  onResetFilters,
  onNewTask,
  onImport,
  onChanged,
}: {
  data: MultiBoardData;
  tasks: TaskDto[]; // đã qua bộ lọc chung với Kanban
  groupBy: ListGroupBy;
  columns: ListColumn[];
  sortBy: SortBy;
  sortOrder: SortOrder;
  onSortChange: (by: SortBy, order: SortOrder) => void;
  onOpenTask: (id: string) => void;
  onResetFilters: () => void;
  onNewTask?: () => void;
  onImport?: () => void;
  onChanged: () => void;
}) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<BulkToast | null>(null);

  const projects = useMemo(() => new Map(data.projects.map((p) => [p.id, p])), [data.projects]);
  const lookup = useMemo(
    () => ({ projects: data.projects, sprintById: new Map(data.sprints.map((s) => [s.id, s])) }),
    [data.projects, data.sprints]
  );
  const groups = useMemo(
    () => groupListTasks(sortListTasks(tasks, sortBy, sortOrder, lookup), groupBy, lookup),
    [tasks, sortBy, sortOrder, groupBy, lookup]
  );
  const grouped = groupBy !== "NONE";
  // Khóa nhóm kèm kiểu nhóm: "none" của Sprint khác "none" của Người thực hiện
  const collapsedKeys = useMemo(
    () => new Set(groups.filter((g) => collapsed.has(`${groupBy}:${g.key}`)).map((g) => g.key)),
    [groups, collapsed, groupBy]
  );
  const visibleIds = useMemo(
    () => groups.flatMap((g) => (grouped && collapsedKeys.has(g.key) ? [] : g.tasks.map((t) => t.id))),
    [groups, grouped, collapsedKeys]
  );

  // ===== Lựa chọn =====
  const canSelect = data.projects.some((p) => BULK_PERMISSIONS.some((perm) => hasProjectPermission(p, perm)));
  const { selected, toggle, setMany, clear } = useTaskSelection(visibleIds);
  const selectedTasks = useMemo(
    () => (selected.size === 0 ? [] : data.tasks.filter((t) => selected.has(t.id))),
    [data.tasks, selected]
  );
  const hasSelection = canSelect && selectedTasks.length > 0;
  const activeSelection = useMemo(() => new Set(selectedTasks.map((t) => t.id)), [selectedTasks]);
  // Đã chọn nhưng không nhìn thấy: bị bộ lọc ẩn hoặc nằm trong nhóm thu gọn
  const hiddenTasks = useMemo(() => {
    const visible = new Set(visibleIds);
    return selectedTasks.filter((t) => !visible.has(t.id));
  }, [selectedTasks, visibleIds]);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => activeSelection.has(id));
  const allMatchingSelected = tasks.every((t) => activeSelection.has(t.id));

  // Esc bỏ chọn. Nghe ở pha capture để biết popover / dialog nào đang mở TRƯỚC khi nó tự đóng vì chính phím Esc này.
  useEffect(() => {
    if (!hasSelection) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      const typing =
        (target.tagName === "INPUT" && (target as HTMLInputElement).type !== "checkbox") ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable;
      if (typing || document.querySelector('[role="dialog"], [role="menu"], .p-dropdown-panel')) return;
      clear();
    }
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [hasSelection, clear]);

  // ===== Dữ liệu cho các ô chọn giá trị =====
  const selectedProjects = useMemo(() => {
    const ids = new Set(selectedTasks.map((t) => t.projectId));
    return data.projects.filter((p) => ids.has(p.id));
  }, [selectedTasks, data.projects]);

  const fieldContext = useMemo(() => {
    const projectIds = selectedProjects.map((p) => p.id);
    // Chỉ người là thành viên của TẤT CẢ dự án đã chọn (tài khoản đang hoạt động)
    const counts = new Map<string, { user: UserLite; count: number }>();
    for (const m of data.members) {
      if (!projectIds.includes(m.projectId) || m.user.isActive === false) continue;
      const entry = counts.get(m.user.id) ?? { user: m.user, count: 0 };
      entry.count++;
      counts.set(m.user.id, entry);
    }
    const onlyProject = projectIds.length === 1 ? projectIds[0] : null;
    return {
      tasks: selectedTasks,
      projectCount: projectIds.length,
      members: Array.from(counts.values())
        .filter((c) => c.count === projectIds.length)
        .map((c) => c.user)
        .sort((a, b) => a.name.localeCompare(b.name, "vi")),
      sprints: data.sprints.filter((s) => s.projectId === onlyProject),
      labels: data.labels.filter((l) => l.projectId === onlyProject),
    };
  }, [selectedProjects, selectedTasks, data.members, data.sprints, data.labels]);

  // ===== Thao tác hàng loạt =====
  const showToast = (next: Omit<BulkToast, "id">) => setToast({ ...next, id: Date.now() });

  async function runBulk(work: () => Promise<void>, errorPrefix: string, retry?: () => void) {
    setBusy(true);
    setToast(null);
    try {
      await work();
    } catch (err) {
      showToast({
        tone: "error",
        message: `${errorPrefix}: ${errorText(err)}`,
        seconds: null,
        action: retry && { label: "Thử lại", run: retry },
      });
    } finally {
      setConfirmOpen(false);
      setBusy(false);
      onChanged(); // kể cả khi lỗi: mất mạng giữa chừng có thể server đã ghi xong
    }
  }

  function applyEdit(taskIds: string[], edit: BulkEdit) {
    // Sửa 1 task: thông báo ghi rõ mã task thay cho số lượng
    const only = taskIds.length === 1 ? data.tasks.find((t) => t.id === taskIds[0]) : undefined;
    const onlyKey = only && taskKey(only, projects);
    return runBulk(
      async () => {
        const result = await callBulkApi<BulkUpdateResponse>("PATCH", { taskIds, changes: edit.changes });
        const { undoId } = result;
        const parts = [
          ...(onlyKey && result.updated.length === 0 ? [] : [`Đã cập nhật ${onlyKey ?? result.updated.length}`]),
          ...(result.unchanged.length ? [`Không thay đổi ${onlyKey ?? result.unchanged.length}`] : []),
          ...skippedText(result.skipped),
        ];
        showToast({
          tone: "ok",
          message: parts.join(" · "),
          seconds: UNDO_SECONDS,
          action: undoId ? { label: "Hoàn tác", run: () => undo(undoId, onlyKey) } : undefined,
        });
      },
      "Không cập nhật được",
      () => applyEdit(taskIds, edit)
    );
  }

  function undo(undoId: string, onlyKey?: string) {
    return runBulk(
      async () => {
        const result = await callBulkApi<BulkUpdateResponse>("PATCH", { undoId });
        const done = onlyKey && result.updated.length === 1 ? onlyKey : `${result.updated.length} task`;
        const parts = [`Đã hoàn tác ${done}`, ...skippedText(result.skipped)];
        // Có task không hoàn tác được thì để người dùng tự đóng
        showToast({ tone: "ok", message: parts.join(" · "), seconds: result.skipped.length ? null : 6 });
      },
      "Không hoàn tác được",
      () => undo(undoId, onlyKey)
    );
  }

  function applyDelete(action: PendingAction) {
    return runBulk(
      async () => {
        const result = await callBulkApi<BulkDeleteResponse>("DELETE", { taskIds: action.taskIds });
        setMany(result.deleted, false);
        const skipped = skippedText([...action.preview.skipped, ...result.skipped]);
        showToast({ tone: "ok", message: [`Đã xóa ${result.deleted.length}`, ...skipped].join(" · "), seconds: 6 });
      },
      "Không xóa được",
      () => applyDelete(action)
    );
  }

  function openConfirm(edit: BulkEdit | null, preview: BulkPreview, taskIds: string[]) {
    setPending({
      id: Date.now(),
      edit,
      taskIds,
      preview,
      applyKeys: preview.apply.map((t) => taskKey(t, projects)),
      unchangedKeys: preview.unchanged.map((t) => taskKey(t, projects)),
      hiddenKeys: hiddenTasks.map((t) => taskKey(t, projects)),
    });
    setConfirmOpen(true);
  }

  function pickEdit(edit: BulkEdit) {
    const preview = previewEdit(selectedTasks, edit, projects);
    const taskIds = selectedTasks.map((t) => t.id);
    // Chọn đúng 1 task, đang nhìn thấy và không bị bỏ qua: áp dụng ngay, vẫn có Hoàn tác
    if (selectedTasks.length === 1 && hiddenTasks.length === 0 && preview.skipped.length === 0) applyEdit(taskIds, edit);
    else openConfirm(edit, preview, taskIds);
  }

  function showHidden() {
    setCollapsed(new Set());
    // Chỉ xóa bộ lọc khi chính bộ lọc đang ẩn task
    const matching = new Set(tasks.map((t) => t.id));
    if (hiddenTasks.some((t) => !matching.has(t.id))) onResetFilters();
  }

  function pickDelete() {
    const preview = previewDelete(selectedTasks, new Set(data.ticketTaskIds), projects);
    // Chỉ gửi đúng các task người dùng xác nhận số lượng -> không bao giờ xóa nhiều hơn số đã gõ
    openConfirm(null, preview, preview.apply.map((t) => t.id));
  }

  // ===== Giao diện =====
  const empty =
    data.tasks.length === 0 ? (
      <EmptyState icon={<ListTodo className="h-10 w-10 text-kz-ink" />} title="Chưa có task nào" text="Tạo task đầu tiên hoặc import từ Excel.">
        {onNewTask && (
          <Button size="sm" onClick={onNewTask} className="rounded-xl text-xs font-bold">
            <Plus className="h-3.5 w-3.5" /> Task mới
          </Button>
        )}
        {onImport && (
          <Button size="sm" variant="outline" onClick={onImport} className="rounded-xl text-xs font-bold text-accent border-kz-orange/60">
            <FileSpreadsheet className="h-3.5 w-3.5" /> Import
          </Button>
        )}
      </EmptyState>
    ) : tasks.length === 0 ? (
      <EmptyState icon={<SearchX className="h-10 w-10 text-kz-ink" />} title="Không có task khớp bộ lọc">
        <Button size="sm" variant="outline" onClick={onResetFilters} className="rounded-xl text-xs font-bold text-accent border-kz-orange/60">
          Xóa bộ lọc
        </Button>
      </EmptyState>
    ) : null;

  const hasCollapsedTasks = visibleIds.length < tasks.length;

  return (
    <div className={"flex flex-1 min-h-0 flex-col gap-2 p-2.5 sm:px-3.5"}>
      {/* Mobile: thanh chế độ chọn */}
      {!isDesktop && hasSelection && (
        <div className="flex shrink-0 items-center gap-2 rounded-xl border border-line bg-surface px-1 text-xs font-semibold text-foreground">
          <button type="button" onClick={clear} aria-label="Thoát chế độ chọn" className="h-11 w-11 flex items-center justify-center text-muted cursor-pointer">
            <X className="h-4 w-4" />
          </button>
          Đã chọn {selectedTasks.length}
          <button type="button" onClick={() => setMany(tasks.map((t) => t.id), true)} className="ml-auto h-11 px-3 text-accent font-bold cursor-pointer">
            Chọn tất cả
          </button>
        </div>
      )}

      {/* Đã chọn hết phần đang hiển thị nhưng còn task trong nhóm thu gọn */}
      {isDesktop && canSelect && allVisibleSelected && hasCollapsedTasks && (
        <div role="status" className="shrink-0 rounded-lg bg-kz-navy-2/20 px-3 py-1.5 text-xs text-foreground">
          {allMatchingSelected ? (
            <>
              Đã chọn tất cả {tasks.length} task khớp bộ lọc.{" "}
              <button type="button" onClick={clear} className="font-bold text-accent hover:underline cursor-pointer">
                Bỏ chọn
              </button>
            </>
          ) : (
            <>
              Đã chọn {visibleIds.length} task đang hiển thị.{" "}
              <button
                type="button"
                onClick={() => setMany(tasks.map((t) => t.id), true)}
                className="font-bold text-accent hover:underline cursor-pointer"
              >
                Chọn tất cả {tasks.length} task khớp bộ lọc
              </button>
            </>
          )}
        </div>
      )}

      {empty ?? (
        <TaskListView
          groups={groups}
          grouped={grouped}
          collapsed={collapsedKeys}
          onToggleGroup={(key) =>
            setCollapsed((prev) => {
              const next = new Set(prev);
              const id = `${groupBy}:${key}`;
              if (!next.delete(id)) next.add(id);
              return next;
            })
          }
          columns={columns}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={onSortChange}
          projects={projects}
          lookup={lookup}
          canSelect={canSelect}
          selected={activeSelection}
          visibleIds={visibleIds}
          onToggle={toggle}
          onSelectMany={setMany}
          onOpenTask={onOpenTask}
          isDesktop={isDesktop}
        />
      )}

      {/* Nằm trong luồng bố cục (không fixed): thanh xuống mấy hàng thì bảng tự co lại, không che dòng cuối */}
      <div className="relative z-40 shrink-0 empty:hidden">
        {hasSelection && (
          <BulkActionBar
            context={fieldContext}
            projects={selectedProjects}
            hiddenCount={hiddenTasks.length}
            busy={busy}
            canDelete={selectedProjects.some((p) => hasProjectPermission(p, BULK_DELETE_PERMISSION))}
            isDesktop={isDesktop}
            onPick={pickEdit}
            onDelete={pickDelete}
            onClear={clear}
            onShowHidden={showHidden}
            onDropHidden={() => setMany(hiddenTasks.map((t) => t.id), false)}
          />
        )}
        {toast && <BulkResultToast key={toast.id} toast={toast} onClose={() => setToast(null)} />}
      </div>

      {pending && (
        <BulkConfirmDialog
          key={pending.id}
          open={confirmOpen}
          mode={pending.edit ? "edit" : "delete"}
          summary={pending.edit?.describe(pending.taskIds.length) ?? ""}
          preview={pending.preview}
          applyKeys={pending.applyKeys}
          unchangedKeys={pending.unchangedKeys}
          hiddenKeys={pending.hiddenKeys}
          busy={busy}
          onConfirm={() => (pending.edit ? applyEdit(pending.taskIds, pending.edit) : applyDelete(pending))}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </div>
  );
}

function EmptyState({ icon, title, text, children }: { icon: React.ReactNode; title: string; text?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
      {icon}
      <div className="text-sm font-bold text-foreground">{title}</div>
      {text && <div className="text-xs text-muted">{text}</div>}
      <div className="flex items-center gap-2 pt-1">{children}</div>
    </div>
  );
}
