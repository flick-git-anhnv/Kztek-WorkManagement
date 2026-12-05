import { PRIORITIES, STATUSES, TASK_TYPES } from "@/lib/constants";
import type { MultiBoardData, TaskDto } from "@/lib/types";
import type { ListGroupBy, SortBy, SortOrder } from "@/components/board/board-toolbar";

// Cột, sắp xếp, nhóm của chế độ Danh sách — hàm thuần, không phụ thuộc React.

export type ListColumnId =
  | "project"
  | "type"
  | "status"
  | "priority"
  | "assignee"
  | "sprint"
  | "dueDate"
  | "storyPoints"
  | "labels"
  | "updatedAt";

export type ListColumn = { id: ListColumnId; label: string; width: number; sortBy?: SortBy; alignRight?: boolean };

// Các cột ẩn/hiện được. Cột chọn, Mã, Tiêu đề luôn hiện.
export const LIST_COLUMNS: ListColumn[] = [
  { id: "project", label: "Dự án", width: 80, sortBy: "PROJECT" },
  { id: "type", label: "Loại", width: 128, sortBy: "TYPE" },
  { id: "status", label: "Trạng thái", width: 152, sortBy: "STATUS" },
  { id: "priority", label: "Ưu tiên", width: 116, sortBy: "PRIORITY" },
  { id: "assignee", label: "Người thực hiện", width: 160, sortBy: "ASSIGNEE" },
  { id: "sprint", label: "Sprint", width: 140, sortBy: "SPRINT" },
  { id: "dueDate", label: "Hạn chót", width: 112, sortBy: "DUE_DATE" },
  { id: "storyPoints", label: "Points", width: 76, sortBy: "STORY_POINTS", alignRight: true },
  { id: "labels", label: "Nhãn", width: 168 },
  { id: "updatedAt", label: "Cập nhật", width: 120, sortBy: "UPDATED_AT" },
];

// Kanban quy ước sortOrder="desc" là chiều tự nhiên: với Hạn chót và Tên thì đó lại là TĂNG dần
const REVERSED_SORTS: SortBy[] = ["DUE_DATE", "TITLE"];

export function isAscending(sortBy: SortBy, order: SortOrder): boolean {
  return REVERSED_SORTS.includes(sortBy) ? order === "desc" : order === "asc";
}

/** Bấm tiêu đề cột: tăng dần -> giảm dần -> về mặc định */
export function nextColumnSort(column: SortBy, sortBy: SortBy, order: SortOrder): [SortBy, SortOrder] {
  const reversed = REVERSED_SORTS.includes(column);
  if (sortBy !== column) return [column, reversed ? "desc" : "asc"];
  return isAscending(sortBy, order) ? [column, reversed ? "asc" : "desc"] : ["MANUAL", "desc"];
}

const rank = (list: readonly { id: string }[], id: string) => list.findIndex((x) => x.id === id);
const PRIORITY_RANK = [...PRIORITIES].reverse(); // Thấp -> Khẩn cấp

export type ListLookup = {
  projects: MultiBoardData["projects"];
  sprintById: Map<string, MultiBoardData["sprints"][number]>;
};

export function sortListTasks(tasks: TaskDto[], sortBy: SortBy, order: SortOrder, lookup: ListLookup): TaskDto[] {
  const manual = (a: TaskDto, b: TaskDto) =>
    rank(STATUSES, a.status) - rank(STATUSES, b.status) || a.position - b.position || a.number - b.number;

  // Giá trị so sánh; null luôn xếp cuối dù tăng hay giảm dần
  const value = (t: TaskDto): string | number | null => {
    switch (sortBy) {
      case "PRIORITY":
        return rank(PRIORITY_RANK, t.priority);
      case "DUE_DATE":
        return t.dueDate ? Date.parse(t.dueDate) : null;
      case "CREATED_AT":
        return Date.parse(t.createdAt);
      case "UPDATED_AT":
        return Date.parse(t.updatedAt);
      case "STORY_POINTS":
        return t.storyPoints;
      case "TITLE":
        return t.title;
      case "STATUS":
        return rank(STATUSES, t.status);
      case "TYPE":
        return rank(TASK_TYPES, t.type);
      case "ASSIGNEE":
        return t.assignee?.name ?? null;
      case "SPRINT":
        return (t.sprintId && lookup.sprintById.get(t.sprintId)?.name) || null;
      case "PROJECT":
        return rank(lookup.projects, t.projectId);
      default:
        return 0;
    }
  };

  const direction = isAscending(sortBy, order) ? 1 : -1;
  const collator = new Intl.Collator("vi", { numeric: true });
  return tasks
    .map((task) => ({ task, v: value(task) }))
    .sort((a, b) => {
      if (a.v !== b.v) {
        if (a.v === null) return 1;
        if (b.v === null) return -1;
        const cmp =
          typeof a.v === "string" && typeof b.v === "string" ? collator.compare(a.v, b.v) : Number(a.v) - Number(b.v);
        if (cmp !== 0) return cmp * direction;
      }
      return manual(a.task, b.task);
    })
    .map((x) => x.task);
}

export type TaskGroup = { key: string; label: string; color?: string; tasks: TaskDto[]; points: number };

const SPRINT_STATUS_ORDER = ["ACTIVE", "PLANNING", "COMPLETED"];

/** Chia nhóm, giữ nguyên thứ tự task bên trong. Nhóm rỗng không xuất hiện. */
export function groupListTasks(tasks: TaskDto[], groupBy: ListGroupBy, lookup: ListLookup): TaskGroup[] {
  const isMulti = lookup.projects.length > 1;
  const projectKey = (id: string) => lookup.projects.find((p) => p.id === id)?.key ?? "";
  const describe = (t: TaskDto): { key: string; label: string; color?: string; order: number } => {
    switch (groupBy) {
      case "STATUS": {
        const i = rank(STATUSES, t.status);
        return { key: t.status, label: STATUSES[i]?.label ?? t.status, color: STATUSES[i]?.color, order: i };
      }
      case "SPRINT": {
        const s = t.sprintId ? lookup.sprintById.get(t.sprintId) : undefined;
        if (!s) return { key: "none", label: "Không sprint", order: 99 };
        return {
          key: s.id,
          label: isMulti ? `${projectKey(s.projectId)} · ${s.name}` : s.name,
          order: SPRINT_STATUS_ORDER.indexOf(s.status),
        };
      }
      case "ASSIGNEE":
        return t.assignee
          ? { key: t.assignee.id, label: t.assignee.name, color: t.assignee.avatarColor, order: 0 }
          : { key: "none", label: "Chưa giao", order: 1 };
      case "PROJECT": {
        const i = rank(lookup.projects, t.projectId);
        const p = lookup.projects[i];
        return { key: t.projectId, label: p ? `${p.key} · ${p.name}` : "", order: i };
      }
      default:
        return { key: "all", label: "", order: 0 };
    }
  };

  const groups = new Map<string, TaskGroup & { order: number }>();
  for (const t of tasks) {
    const info = describe(t);
    let group = groups.get(info.key);
    if (!group) groups.set(info.key, (group = { ...info, tasks: [], points: 0 }));
    group.tasks.push(t);
    group.points += t.storyPoints ?? 0;
  }
  return Array.from(groups.values()).sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, "vi"));
}

// Hạn chót lưu 00:00 UTC -> hiển thị theo ngày UTC (giống modal chi tiết)
export function formatDueDate(iso: string): string {
  return iso.slice(0, 10).split("-").reverse().join("/");
}

/** yyyy-mm-dd theo giờ máy người dùng */
export function localDay(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Quá hạn tính từ ngày HÔM SAU hạn chót (task đến hạn hôm nay chưa quá hạn) */
export function isTaskOverdue(task: { dueDate: string | null; status: string }): boolean {
  return !!task.dueDate && task.status !== "DONE" && task.dueDate.slice(0, 10) < localDay();
}
