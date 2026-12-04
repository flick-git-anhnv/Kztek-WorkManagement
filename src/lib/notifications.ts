import { notificationQueue } from "@/lib/notification-queue";

export type NotificationType =
  | "ASSIGNED"
  | "STATUS_CHANGED"
  | "COMMENTED"
  | "MENTIONED"
  | "DUE_SOON"
  | "TICKET_CREATED"
  | "TICKET_UPDATED"
  | "TASK_ASSIGNED_BULK" // giao nhiều việc 1 lần (import / sửa hàng loạt) — 1 thông báo / người
  | "IMPORT_RESULT"; // kết quả import gửi cho chính người import

export type CreateNotificationParams = {
  userId: string;
  actorId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  link?: string | null;
  projectId?: string;
  // Mặc định bỏ qua thông báo gửi cho chính người thao tác; true để vẫn gửi (vd: kết quả import)
  allowSelf?: boolean;
};

/**
 * Gửi thông báo chung: Đẩy vào Hàng đợi Bất đồng bộ (Non-blocking / Đa luồng ngầm)
 */
export async function sendNotification(params: CreateNotificationParams): Promise<void> {
  notificationQueue.enqueue({
    type: "CUSTOM_NOTIFICATION",
    userId: params.userId,
    actorId: params.actorId,
    notificationType: params.type,
    title: params.title,
    message: params.message,
    link: params.link,
    projectId: params.projectId,
    allowSelf: params.allowSelf,
  });
}

/**
 * Thông báo GỘP khi giao nhiều việc cho 1 người trong 1 thao tác (Import / Sửa hàng loạt):
 * mỗi người nhận đúng 1 thông báo trên mỗi kênh (in-app / email / Zalo / Discord) thay vì N thông báo.
 * - Gom theo assigneeId, bỏ qua việc tự giao cho chính mình.
 * - Người chỉ được giao 1 việc -> dùng thông báo TASK_ASSIGNED cũ.
 * Trả về số người được giao việc (không tính người thao tác). Ai thực sự nhận thông báo còn tùy cài đặt cá nhân.
 */
export function notifyTasksAssignedBulk(params: {
  // projectId ở từng task: khi 1 thao tác gồm task của nhiều dự án (mỗi người vẫn chỉ nhận 1 thông báo)
  assignments: { taskId: string; assigneeId: string | null; projectId?: string }[];
  actorId: string;
  projectId?: string;
  source: "import" | "bulk";
}): number {
  const byAssignee = new Map<string, { taskId: string; projectId: string }[]>();
  for (const a of params.assignments) {
    const projectId = a.projectId ?? params.projectId;
    if (!projectId || !a.assigneeId || a.assigneeId === params.actorId) continue;
    const list = byAssignee.get(a.assigneeId) ?? [];
    list.push({ taskId: a.taskId, projectId });
    byAssignee.set(a.assigneeId, list);
  }

  for (const [assigneeId, tasks] of byAssignee) {
    if (tasks.length === 1) {
      notifyTaskAssigned({ ...tasks[0], assigneeId, actorId: params.actorId });
    } else {
      notificationQueue.enqueue({
        type: "TASKS_ASSIGNED_BULK",
        taskIds: tasks.map((t) => t.taskId),
        assigneeId,
        actorId: params.actorId,
        source: params.source,
      });
    }
  }
  return byAssignee.size;
}

/**
 * Thông báo GỘP khi đổi trạng thái nhiều việc trong 1 thao tác: mỗi người liên quan (người thực hiện, người tạo)
 * nhận 1 thông báo. Chỉ 1 việc đổi trạng thái -> dùng thông báo cũ.
 */
export function notifyTasksStatusChangedBulk(params: {
  changes: { taskId: string; projectId: string; oldStatus: string; newStatus: string | null }[];
  actorId: string;
}): void {
  const changes = params.changes.flatMap((c) => (c.newStatus ? [{ ...c, newStatus: c.newStatus }] : []));
  if (changes.length === 0) return;
  if (changes.length === 1) {
    const { taskId, projectId, oldStatus, newStatus } = changes[0];
    notifyTaskStatusChanged({ taskId, projectId, oldStatus, newStatus, actorId: params.actorId });
    return;
  }
  notificationQueue.enqueue({
    type: "TASKS_STATUS_BULK",
    taskIds: changes.map((c) => c.taskId),
    newStatus: changes[0].newStatus, // 1 thao tác hàng loạt chỉ có 1 trạng thái đích
    actorId: params.actorId,
  });
}

/**
 * Kích hoạt thông báo khi GIAO VIỆC (Task Assigned):
 * Đẩy vào Hàng đợi Bất đồng bộ ngầm (0ms, không chặn HTTP Response)
 */
export function notifyTaskAssigned(params: {
  taskId: string;
  assigneeId: string;
  actorId: string;
  projectId: string;
}): void {
  if (!params.assigneeId) return;
  // Tự giao việc cho chính mình thì không cần thông báo
  if (params.assigneeId === params.actorId) return;

  notificationQueue.enqueue({
    type: "TASK_ASSIGNED",
    taskId: params.taskId,
    assigneeId: params.assigneeId,
    actorId: params.actorId,
    projectId: params.projectId,
  });
}

/**
 * Kích hoạt thông báo khi THAY ĐỔI TRẠNG THÁI (Status Changed):
 * Đẩy vào Hàng đợi Bất đồng bộ ngầm (0ms, không chặn HTTP Response)
 */
export function notifyTaskStatusChanged(params: {
  taskId: string;
  actorId: string;
  oldStatus: string;
  newStatus: string;
  projectId: string;
}): void {
  notificationQueue.enqueue({
    type: "TASK_STATUS_CHANGED",
    taskId: params.taskId,
    actorId: params.actorId,
    oldStatus: params.oldStatus,
    newStatus: params.newStatus,
    projectId: params.projectId,
  });
}

/**
 * Kích hoạt thông báo khi GẮN THẺ / TAG (@mention):
 * Đẩy vào Hàng đợi Bất đồng bộ ngầm (0ms, không chặn HTTP Response)
 */
export function notifyTaskMention(params: {
  taskId: string;
  authorId: string;
  commentBody: string;
  mentionedUserIds: string[];
  projectId: string;
}): void {
  if (!params.mentionedUserIds || params.mentionedUserIds.length === 0) return;

  notificationQueue.enqueue({
    type: "TASK_MENTION",
    taskId: params.taskId,
    authorId: params.authorId,
    commentBody: params.commentBody,
    mentionedUserIds: params.mentionedUserIds,
    projectId: params.projectId,
  });
}

/**
 * Kích hoạt thông báo khi CÓ BÌNH LUẬN MỚI (Task Comment):
 * Đẩy vào Hàng đợi Bất đồng bộ ngầm (0ms, không chặn HTTP Response)
 */
export function notifyTaskComment(params: {
  taskId: string;
  authorId: string;
  commentBody: string;
  projectId: string;
  excludeUserIds?: string[];
}): void {
  notificationQueue.enqueue({
    type: "TASK_COMMENT",
    taskId: params.taskId,
    authorId: params.authorId,
    commentBody: params.commentBody,
    projectId: params.projectId,
    excludeUserIds: params.excludeUserIds,
  });
}