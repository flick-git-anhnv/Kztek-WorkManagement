import type { TaskDto } from "@/lib/types";
import type { BoardFilters } from "@/components/board/board-toolbar";
import { descriptionToPlainText } from "@/lib/task-description";

// Bộ lọc Board — dùng chung cho Kanban và Danh sách. Hàm thuần.

// Văn bản để tìm kiếm của mô tả: chỉ tính lại khi mô tả đổi (Board tải lại liên tục theo realtime,
// bóc HTML của hàng nghìn task ở mỗi lần gõ phím sẽ gây khựng).
const SEARCH_CACHE_MAX = 5000;
const searchTextCache = new Map<string, { source: string; text: string }>();

function searchableDescription(task: TaskDto): string {
  if (!task.description) return "";
  const cached = searchTextCache.get(task.id);
  if (cached && cached.source === task.description) return cached.text;
  const text = normalizeSearch(descriptionToPlainText(task.description));
  if (searchTextCache.size >= SEARCH_CACHE_MAX) searchTextCache.clear();
  searchTextCache.set(task.id, { source: task.description, text });
  return text;
}

// Gộp khoảng trắng: trình soạn thảo lưu dấu cách liền nhau bằng &nbsp;
const normalizeSearch = (s: string) => s.replace(/\s+/g, " ").toLowerCase();

export function filterBoardTasks(
  tasks: TaskDto[],
  filters: BoardFilters,
  projectKey: (projectId: string) => string,
  now = new Date()
): TaskDto[] {
  const q = filters.search.trim().toLowerCase();
  const descQuery = normalizeSearch(q);
  const { sprint, assignee, status, priority, time, type } = filters;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfToday = new Date(startOfToday.getTime() + 86400000 - 1);
  const endOfWeek = new Date(startOfToday.getTime() + 7 * 86400000);

  return tasks.filter((t) => {
    if (sprint !== "ALL") {
      if (sprint === "NONE" && t.sprintId) return false;
      if (sprint !== "NONE" && t.sprintId !== sprint) return false;
    }

    if (status !== "ALL" && t.status !== status) return false;

    if (assignee !== "ALL") {
      if (assignee === "UNASSIGNED" && t.assigneeId) return false;
      if (assignee !== "UNASSIGNED" && t.assigneeId !== assignee) return false;
    }

    if (priority !== "ALL" && t.priority !== priority) return false;
    if (type !== "ALL" && t.type !== type) return false;

    if (time !== "ALL") {
      if (time === "NO_DUE_DATE" && t.dueDate) return false;
      if (time === "TODAY") {
        if (!t.dueDate) return false;
        const d = new Date(t.dueDate);
        if (d < startOfToday || d > endOfToday) return false;
      }
      if (time === "THIS_WEEK") {
        if (!t.dueDate) return false;
        const d = new Date(t.dueDate);
        if (d < startOfToday || d > endOfWeek) return false;
      }
      if (time === "OVERDUE") {
        if (!t.dueDate || t.status === "DONE") return false;
        const d = new Date(t.dueDate);
        if (d >= startOfToday) return false;
      }
    }

    // Tìm kiếm chạy sau cùng (tốn nhất)
    if (!q) return true;
    return (
      `${projectKey(t.projectId)}-${t.number}`.toLowerCase().includes(q) ||
      t.title.toLowerCase().includes(q) ||
      searchableDescription(t).includes(descQuery)
    );
  });
}
