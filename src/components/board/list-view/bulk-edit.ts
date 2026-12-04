import type { BoardProjectDto, TaskDto } from "@/lib/types";
import { isViewer } from "@/lib/permissions";
import {
  BULK_DELETE_PERMISSION,
  BULK_FIELD_PERMISSION,
  BULK_SKIP_LABEL,
  type BulkChanges,
  type BulkField,
  type BulkSkipReason,
} from "@/lib/task-bulk";

// Tính trước ở client để hiện hộp xác nhận / vô hiệu nút. Server luôn kiểm tra lại và là kết quả cuối cùng.

export type BulkEdit = {
  field: BulkField;
  changes: BulkChanges;
  describe: (count: number) => string; // "Đổi trạng thái 12 task → Đang thực hiện"
};

export type SkippedItem = { key: string | null; reason: BulkSkipReason };
export type BulkPreview = { apply: TaskDto[]; unchanged: TaskDto[]; skipped: SkippedItem[] };
export type ProjectLookup = Map<string, BoardProjectDto>;

/** Quyền thực tế ở 1 dự án: Viewer không được sửa gì dù vai trò hệ thống có quyền */
export function hasProjectPermission(project: BoardProjectDto | undefined, permission: string): boolean {
  return !!project && !isViewer(project.currentRole) && (project.permissions ?? []).includes(permission);
}

export const BULK_PERMISSIONS = Array.from(new Set([...Object.values(BULK_FIELD_PERMISSION), BULK_DELETE_PERMISSION]));

export function taskKey(task: TaskDto, projects: ProjectLookup): string {
  return `${projects.get(task.projectId)?.key ?? ""}-${task.number}`;
}

function isUnchanged(task: TaskDto, { addLabelIds = [], removeLabelIds = [], ...values }: BulkChanges): boolean {
  const labelIds = task.labels.map((l) => l.label.id);
  return (
    (Object.keys(values) as (keyof typeof values)[]).every((f) => {
      const current = f === "dueDate" ? task.dueDate?.slice(0, 10) ?? null : task[f] ?? null;
      return current === (values[f] ?? null);
    }) &&
    addLabelIds.every((id) => labelIds.includes(id)) &&
    !removeLabelIds.some((id) => labelIds.includes(id))
  );
}

export function previewEdit(tasks: TaskDto[], edit: BulkEdit, projects: ProjectLookup): BulkPreview {
  const preview: BulkPreview = { apply: [], unchanged: [], skipped: [] };
  for (const task of tasks) {
    if (!hasProjectPermission(projects.get(task.projectId), BULK_FIELD_PERMISSION[edit.field])) {
      preview.skipped.push({ key: taskKey(task, projects), reason: "NO_PERMISSION" });
    } else if (isUnchanged(task, edit.changes)) preview.unchanged.push(task);
    else preview.apply.push(task);
  }
  return preview;
}

export function previewDelete(tasks: TaskDto[], ticketTaskIds: Set<string>, projects: ProjectLookup): BulkPreview {
  const preview: BulkPreview = { apply: [], unchanged: [], skipped: [] };
  for (const task of tasks) {
    const key = taskKey(task, projects);
    if (!hasProjectPermission(projects.get(task.projectId), BULK_DELETE_PERMISSION)) {
      preview.skipped.push({ key, reason: "NO_PERMISSION" });
    } else if (ticketTaskIds.has(task.id)) preview.skipped.push({ key, reason: "HAS_TICKET" });
    else preview.apply.push(task);
  }
  return preview;
}

export function groupSkipped(skipped: SkippedItem[]): { reason: BulkSkipReason; count: number; keys: string[] }[] {
  const groups = new Map<BulkSkipReason, { reason: BulkSkipReason; count: number; keys: string[] }>();
  for (const s of skipped) {
    const g = groups.get(s.reason) ?? { reason: s.reason, count: 0, keys: [] };
    g.count++;
    if (s.key) g.keys.push(s.key);
    groups.set(s.reason, g);
  }
  return Array.from(groups.values());
}

/** "Bỏ qua 2 (không có quyền: KZ-3, OPS-8)" */
export function skippedText(skipped: SkippedItem[]): string[] {
  return groupSkipped(skipped).map(({ reason, count, keys }) => {
    const shown = keys.slice(0, 5).join(", ") + (keys.length > 5 ? ", …" : "");
    return `Bỏ qua ${count} (${BULK_SKIP_LABEL[reason]}${shown ? `: ${shown}` : ""})`;
  });
}
