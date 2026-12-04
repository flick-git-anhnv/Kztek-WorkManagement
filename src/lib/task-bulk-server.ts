import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import type { SessionUser } from "@/lib/auth";
import { priorityMeta, statusMeta, typeMeta } from "@/lib/constants";
import { isViewer } from "@/lib/permissions";
import { getProjectPermissionsMap } from "@/lib/permissions-server";
import {
  BULK_DELETE_PERMISSION,
  BULK_FIELD_PERMISSION,
  type BulkChanges,
  type BulkDeleteResponse,
  type BulkField,
  type BulkSkipped,
} from "@/lib/task-bulk";

// =============================================================================
// Sửa / xóa hàng loạt & hoàn tác. Sửa và hoàn tác cùng đi qua applyTaskPatches
// nên luôn chung kiểm tra quyền, ràng buộc dự án, Activity.
// =============================================================================

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

type TaskValues = {
  status: string;
  priority: string;
  type: string;
  assigneeId: string | null;
  sprintId: string | null;
  dueDate: Date | null;
  storyPoints: number | null;
};
type ValueField = keyof TaskValues;

/** Thay đổi cho 1 task. `expect` (hoàn tác): chỉ ghi khi giá trị hiện tại vẫn là giá trị mình đã đặt */
export type TaskPatch = {
  taskId: string;
  set: Partial<TaskValues>;
  expect?: Partial<TaskValues>;
  completedAt?: Date | null; // hoàn tác: trả lại đúng thời điểm hoàn thành cũ
  addLabelIds: string[];
  removeLabelIds: string[];
};

export type ChangedTask = {
  taskId: string;
  projectId: string;
  oldStatus: string;
  newStatus: string | null; // null = không đổi trạng thái
  newAssigneeId: string | null; // null = không giao cho ai mới
};

export type ApplyResult = {
  changed: ChangedTask[];
  unchanged: string[];
  skipped: BulkSkipped[];
  undoPatches: TaskPatch[];
};

type ProjectAccess = { key: string; permissions: Set<string> };

const TX_OPTIONS = { maxWait: 10000, timeout: 30000 };

/**
 * Quyền của user ở từng dự án. Không có trong Map = người ngoài dự án.
 * Viewer của dự án không được sửa gì, kể cả khi vai trò hệ thống có tasks.edit (giống PATCH task đơn).
 */
async function loadProjectAccess(user: SessionUser, projectIds: string[]): Promise<Map<string, ProjectAccess>> {
  const rows = await prisma.project.findMany({
    where: { id: { in: projectIds } },
    select: { id: true, key: true, ownerId: true, members: { where: { userId: user.id }, select: { role: true } } },
  });
  const accessible = rows
    .filter((p) => p.members.length > 0 || user.role === "ADMIN")
    .map((p) => ({ id: p.id, key: p.key, ownerId: p.ownerId, role: p.members[0]?.role ?? "OWNER" }));
  const permissions = await getProjectPermissionsMap(user, accessible);
  return new Map(
    accessible.map((p) => [
      p.id,
      { key: p.key, permissions: new Set(isViewer(p.role) ? [] : permissions.get(p.id)) },
    ])
  );
}

/** Task thuộc các dự án user tham gia. Task khác (đã xóa / dự án lạ) bị coi như không tồn tại. */
async function resolveAccessibleTasks(user: SessionUser, taskIds: string[]) {
  const rows = await prisma.task.findMany({ where: { id: { in: taskIds } }, select: { id: true, projectId: true } });
  const access = await loadProjectAccess(user, Array.from(new Set(rows.map((t) => t.projectId))));
  return { access, ids: rows.filter((t) => access.has(t.projectId)).map((t) => t.id) };
}

/** Khóa các dòng task tới hết transaction: giá trị vừa đọc không bị người khác đổi trước khi ghi */
async function lockTasks(tx: Tx, ids: string[]) {
  await tx.$queryRaw`SELECT id FROM "Task" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
}

const dayOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

function sameValue(field: ValueField, a: Partial<TaskValues>, b: Partial<TaskValues>): boolean {
  if (field === "dueDate") return dayOf(a.dueDate ?? null) === dayOf(b.dueDate ?? null);
  return (a[field] ?? null) === (b[field] ?? null);
}

const formatDay = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10).split("-").reverse().join("/") : "trống");

export function changesToPatches(taskIds: string[], changes: BulkChanges): TaskPatch[] {
  const { addLabelIds = [], removeLabelIds = [], dueDate, ...values } = changes;
  const set: Partial<TaskValues> = { ...values };
  if (dueDate !== undefined) set.dueDate = dueDate ? new Date(dueDate) : null;
  // Bỏ khóa undefined để Object.keys(set) đúng là các trường cần đổi
  for (const k of Object.keys(set) as ValueField[]) if (set[k] === undefined) delete set[k];
  return taskIds.map((taskId) => ({ taskId, set, addLabelIds, removeLabelIds }));
}

export async function applyTaskPatches(user: SessionUser, patches: TaskPatch[]): Promise<ApplyResult> {
  const { access, ids } = await resolveAccessibleTasks(user, patches.map((p) => p.taskId));
  if (ids.length === 0) {
    return {
      changed: [],
      unchanged: [],
      skipped: patches.map((p) => ({ taskId: p.taskId, key: null, reason: "NOT_FOUND" })),
      undoPatches: [],
    };
  }

  return prisma.$transaction(async (tx) => {
    await lockTasks(tx, ids);

    const assigneeIds = Array.from(new Set(patches.flatMap((p) => p.set.assigneeId ?? [])));
    const sprintIds = Array.from(new Set(patches.flatMap((p) => p.set.sprintId ?? [])));
    const labelIds = Array.from(new Set(patches.flatMap((p) => p.addLabelIds)));
    const projectIds = Array.from(access.keys());

    const tasks = await tx.task.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        projectId: true,
        number: true,
        status: true,
        priority: true,
        type: true,
        assigneeId: true,
        sprintId: true,
        dueDate: true,
        storyPoints: true,
        completedAt: true,
        labels: { select: { labelId: true } },
      },
    });
    // Người thực hiện, sprint, nhãn phải thuộc đúng dự án của task
    const members = assigneeIds.length
      ? await tx.projectMember.findMany({
          where: { projectId: { in: projectIds }, userId: { in: assigneeIds }, user: { isActive: true } },
          select: { projectId: true, userId: true, user: { select: { name: true } } },
        })
      : [];
    // Hoàn tác: trả lại người cũ dù người đó đã rời dự án / bị khóa tài khoản
    const previousAssignees =
      assigneeIds.length && patches.some((p) => p.expect)
        ? await tx.user.findMany({ where: { id: { in: assigneeIds } }, select: { id: true, name: true } })
        : [];
    const sprints = sprintIds.length
      ? await tx.sprint.findMany({ where: { id: { in: sprintIds } }, select: { id: true, projectId: true, name: true } })
      : [];
    const labels = labelIds.length
      ? await tx.label.findMany({ where: { id: { in: labelIds } }, select: { id: true, projectId: true } })
      : [];

    const taskById = new Map(tasks.map((t) => [t.id, t]));
    const memberName = new Map(members.map((m) => [`${m.projectId}:${m.userId}`, m.user.name]));
    const userName = new Map(previousAssignees.map((u) => [u.id, u.name]));
    const sprintById = new Map(sprints.map((s) => [s.id, s]));
    const labelProject = new Map(labels.map((l) => [l.id, l.projectId]));

    const result: ApplyResult = { changed: [], unchanged: [], skipped: [], undoPatches: [] };
    const now = new Date();
    // Task có cùng dữ liệu ghi -> 1 câu updateMany
    const updates = new Map<string, { ids: string[]; data: Partial<TaskValues> & { completedAt?: Date | null } }>();
    const activities: { taskId: string; actorId: string; action: string; detail: string }[] = [];
    const labelsToAdd: { taskId: string; labelId: string }[] = [];
    const labelsToRemove = new Map<string, string[]>(); // labelId -> taskIds

    for (const patch of patches) {
      const task = taskById.get(patch.taskId);
      const project = task && access.get(task.projectId);
      if (!task || !project) {
        result.skipped.push({ taskId: patch.taskId, key: null, reason: "NOT_FOUND" });
        continue;
      }
      const skip = (reason: BulkSkipped["reason"]) =>
        result.skipped.push({ taskId: task.id, key: `${project.key}-${task.number}`, reason });

      const fields = Object.keys(patch.set) as ValueField[];
      const needed: BulkField[] = [...fields];
      if (patch.addLabelIds.length || patch.removeLabelIds.length) needed.push("labels");
      if (!needed.every((f) => project.permissions.has(BULK_FIELD_PERMISSION[f]))) {
        skip("NO_PERMISSION");
        continue;
      }

      const changedFields = fields.filter((f) => !sameValue(f, task, patch.set));
      const current = new Set(task.labels.map((l) => l.labelId));
      const added = patch.addLabelIds.filter((id) => !current.has(id));
      const removed = patch.removeLabelIds.filter((id) => current.has(id));
      if (changedFields.length === 0 && added.length === 0 && removed.length === 0) {
        result.unchanged.push(task.id);
        continue;
      }

      const { expect } = patch;
      if (expect && changedFields.some((f) => !sameValue(f, task, expect))) {
        skip("CHANGED");
        continue;
      }
      const assigneeId = changedFields.includes("assigneeId") ? patch.set.assigneeId ?? null : null;
      const assigneeName = !assigneeId
        ? undefined
        : expect
          ? userName.get(assigneeId)
          : memberName.get(`${task.projectId}:${assigneeId}`);
      if (assigneeId && assigneeName === undefined) {
        skip("NOT_MEMBER");
        continue;
      }
      const sprint = patch.set.sprintId ? sprintById.get(patch.set.sprintId) : undefined;
      if (
        (patch.set.sprintId && sprint?.projectId !== task.projectId) ||
        patch.addLabelIds.some((id) => labelProject.get(id) !== task.projectId)
      ) {
        skip("WRONG_PROJECT");
        continue;
      }

      // ----- Dữ liệu ghi + giá trị cũ để hoàn tác -----
      const data: Partial<TaskValues> & { completedAt?: Date | null } = {};
      const before: Partial<TaskValues> = {};
      const after: Partial<TaskValues> = {};
      for (const f of changedFields) {
        Object.assign(data, { [f]: patch.set[f] });
        Object.assign(after, { [f]: patch.set[f] });
        Object.assign(before, { [f]: task[f] });
      }
      const newStatus = changedFields.includes("status") ? patch.set.status! : null;
      if (newStatus) {
        data.completedAt = patch.completedAt !== undefined ? patch.completedAt : newStatus === "DONE" ? now : null;
      }
      const groupKey = JSON.stringify(data);
      const group = updates.get(groupKey) ?? { ids: [], data };
      group.ids.push(task.id);
      updates.set(groupKey, group);

      for (const labelId of added) labelsToAdd.push({ taskId: task.id, labelId });
      for (const labelId of removed) labelsToRemove.set(labelId, [...(labelsToRemove.get(labelId) ?? []), task.id]);

      // ----- Activity (cùng action / cách viết với sửa từng task) -----
      const log = (action: string, detail: string) => activities.push({ taskId: task.id, actorId: user.id, action, detail });
      if (newStatus) {
        log("STATUS_CHANGED", `chuyển trạng thái từ ${statusMeta(task.status).label} sang ${statusMeta(newStatus).label}`);
      }
      if (changedFields.includes("assigneeId")) log("ASSIGNED", assigneeId ? `giao task cho ${assigneeName}` : "bỏ assignee");
      const details: string[] = [];
      if (data.priority) details.push(`đổi ưu tiên sang ${priorityMeta(data.priority).label}`);
      if (data.type) details.push(`đổi loại sang ${typeMeta(data.type).label}`);
      if (data.dueDate !== undefined) details.push(`đổi hạn chót sang ${formatDay(data.dueDate)}`);
      if (data.storyPoints !== undefined) details.push(`đổi story points sang ${data.storyPoints ?? "trống"}`);
      if (data.sprintId !== undefined) details.push(sprint ? `chuyển vào sprint ${sprint.name}` : "đưa ra khỏi sprint");
      if (added.length) details.push(`thêm ${added.length} nhãn`);
      if (removed.length) details.push(`gỡ ${removed.length} nhãn`);
      if (details.length) log("UPDATED", details.join(", "));

      result.changed.push({
        taskId: task.id,
        projectId: task.projectId,
        oldStatus: task.status,
        newStatus,
        newAssigneeId: assigneeId,
      });
      result.undoPatches.push({
        taskId: task.id,
        set: before,
        expect: after,
        completedAt: newStatus ? task.completedAt : undefined,
        addLabelIds: removed,
        removeLabelIds: added,
      });
    }

    for (const { ids: groupIds, data } of updates.values()) {
      await tx.task.updateMany({ where: { id: { in: groupIds } }, data: { ...data, updatedAt: now } });
    }
    for (const [labelId, taskIds] of labelsToRemove) {
      await tx.taskLabel.deleteMany({ where: { labelId, taskId: { in: taskIds } } });
    }
    if (labelsToAdd.length) await tx.taskLabel.createMany({ data: labelsToAdd, skipDuplicates: true });
    if (activities.length) await tx.activity.createMany({ data: activities });

    return result;
  }, TX_OPTIONS);
}

/** Xóa hàng loạt: bỏ qua task không có quyền xóa và task đang liên kết Ticket khách hàng */
export async function deleteTasks(
  user: SessionUser,
  taskIds: string[]
): Promise<BulkDeleteResponse & { projectIds: string[] }> {
  const { access, ids } = await resolveAccessibleTasks(user, taskIds);
  if (ids.length === 0) {
    return { deleted: [], skipped: taskIds.map((taskId) => ({ taskId, key: null, reason: "NOT_FOUND" })), projectIds: [] };
  }

  return prisma.$transaction(async (tx) => {
    await lockTasks(tx, ids);
    const tasks = await tx.task.findMany({
      where: { id: { in: ids } },
      select: { id: true, projectId: true, number: true, customerTicket: { select: { id: true } } },
    });
    const taskById = new Map(tasks.map((t) => [t.id, t]));

    const deleted: string[] = [];
    const skipped: BulkSkipped[] = [];
    const projectIds = new Set<string>();
    for (const taskId of taskIds) {
      const task = taskById.get(taskId);
      const project = task && access.get(task.projectId);
      if (!task || !project) {
        skipped.push({ taskId, key: null, reason: "NOT_FOUND" });
        continue;
      }
      const key = `${project.key}-${task.number}`;
      if (!project.permissions.has(BULK_DELETE_PERMISSION)) skipped.push({ taskId, key, reason: "NO_PERMISSION" });
      else if (task.customerTicket) skipped.push({ taskId, key, reason: "HAS_TICKET" });
      else {
        deleted.push(taskId);
        projectIds.add(task.projectId);
      }
    }
    if (deleted.length) await tx.task.deleteMany({ where: { id: { in: deleted } } });
    return { deleted, skipped, projectIds: Array.from(projectIds) };
  }, TX_OPTIONS);
}

// -----------------------------------------------------------------------------
// Dữ liệu hoàn tác giữ ở server (client chỉ cầm undoId): không sửa được giá trị cũ / completedAt.
// Lưu trong RAM như bus & rate-limit; khởi động lại server thì hết hoàn tác.
// -----------------------------------------------------------------------------
const UNDO_TTL_MS = 10 * 60 * 1000; // nút Hoàn tác dừng đếm khi hover nên giữ lâu hơn 10 giây
const UNDO_MAX_ENTRIES = 500;

type UndoEntry = { userId: string; patches: TaskPatch[]; expiresAt: number };
const globalForUndo = globalThis as unknown as { taskBulkUndo?: Map<string, UndoEntry> };
const undoStore = (globalForUndo.taskBulkUndo ??= new Map<string, UndoEntry>());

export function saveUndo(userId: string, patches: TaskPatch[]): string | null {
  if (patches.length === 0) return null;
  const now = Date.now();
  for (const [id, entry] of undoStore) {
    // Map giữ thứ tự thêm vào -> phần tử đầu là cũ nhất
    if (entry.expiresAt > now && undoStore.size < UNDO_MAX_ENTRIES) break;
    undoStore.delete(id);
  }
  const id = randomUUID();
  undoStore.set(id, { userId, patches, expiresAt: now + UNDO_TTL_MS });
  return id;
}

export function getUndo(userId: string, undoId: string): TaskPatch[] | null {
  const entry = undoStore.get(undoId);
  return entry && entry.userId === userId && entry.expiresAt > Date.now() ? entry.patches : null;
}

export function dropUndo(undoId: string) {
  undoStore.delete(undoId);
}
