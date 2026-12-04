import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { publish } from "@/lib/bus";
import { checkRateLimit, createRateLimitResponse } from "@/lib/rate-limit";
import { notifyTasksAssignedBulk, notifyTasksStatusChangedBulk } from "@/lib/notifications";
import { BULK_MAX_TASKS, type BulkDeleteResponse, type BulkUpdateResponse } from "@/lib/task-bulk";
import { applyTaskPatches, changesToPatches, deleteTasks, dropUndo, getUndo, saveUndo } from "@/lib/task-bulk-server";

const idSchema = z.string().min(1).max(64);
const taskIdsSchema = z
  .array(idSchema)
  .min(1)
  .max(BULK_MAX_TASKS, `Tối đa ${BULK_MAX_TASKS} task mỗi lần`)
  .transform((ids) => Array.from(new Set(ids)));
const labelIdsSchema = z.array(idSchema).max(100).optional();

const changesSchema = z
  .strictObject({
    status: z.enum(["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]).optional(),
    priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
    type: z.enum(["TASK", "STORY", "BUG", "EPIC"]).optional(),
    dueDate: z.iso.date().nullable().optional(),
    storyPoints: z.number().int().min(0).max(100).nullable().optional(),
    assigneeId: idSchema.nullable().optional(),
    sprintId: idSchema.nullable().optional(),
    addLabelIds: labelIdsSchema,
    removeLabelIds: labelIdsSchema,
  })
  .refine((c) => Object.values(c).some((v) => v !== undefined && !(Array.isArray(v) && v.length === 0)), "Chưa chọn thay đổi nào")
  .refine((c) => !c.addLabelIds?.some((id) => c.removeLabelIds?.includes(id)), "Không thể vừa thêm vừa gỡ cùng một nhãn");

const updateSchema = z.union([
  z.strictObject({ undoId: z.uuid() }),
  z.strictObject({ taskIds: taskIdsSchema, changes: changesSchema }),
]);
const deleteSchema = z.strictObject({ taskIds: taskIdsSchema });

function invalidResponse(body: unknown) {
  const ids = (body as { taskIds?: unknown } | null)?.taskIds;
  const tooMany = Array.isArray(ids) && ids.length > BULK_MAX_TASKS;
  return NextResponse.json(
    { error: tooMany ? `Tối đa ${BULK_MAX_TASKS} task mỗi lần` : "Dữ liệu không hợp lệ" },
    { status: 400 }
  );
}

function limitRequests(userId: string, kind: "update" | "delete") {
  const rl = checkRateLimit(`tasks-bulk:${kind}:${userId}`, { windowMs: 60 * 1000, maxRequests: kind === "update" ? 40 : 10 });
  if (rl.success) return null;
  return createRateLimitResponse(`Thao tác quá nhanh, thử lại sau ${Math.ceil(rl.resetMs / 1000)} giây.`, rl);
}

function errorResponse(err: unknown, method: string) {
  if (err instanceof Response) return NextResponse.json({ error: "Unauthorized" }, { status: err.status || 401 });
  // Sprint / nhãn / ticket vừa bị người khác đổi giữa chừng (khóa ngoại, xung đột) -> chưa ghi gì
  const code = (err as { code?: string })?.code;
  if (code === "P2003" || code === "P2025" || code === "P2034") {
    return NextResponse.json({ error: "Dữ liệu vừa được người khác thay đổi. Vui lòng thử lại." }, { status: 409 });
  }
  console.error(`${method} /api/tasks/bulk error:`, err);
  return NextResponse.json({ error: "Lỗi hệ thống, chưa rõ thay đổi đã được lưu hay chưa. Hãy kiểm tra lại danh sách trước khi thử lại." }, { status: 500 });
}

/**
 * PATCH /api/tasks/bulk
 * - { taskIds, changes }: đổi cùng giá trị cho nhiều task (nhiều dự án). Kiểm tra quyền theo từng dự án & từng trường;
 *   task không đủ điều kiện bị bỏ qua kèm lý do.
 * - { undoId }: hoàn tác lần sửa trước, không đè lên thay đổi người khác vừa thực hiện.
 */
export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const limited = limitRequests(user.id, "update");
    if (limited) return limited;

    const body = await req.json().catch(() => null);
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) return invalidResponse(body);

    const undoId = "undoId" in parsed.data ? parsed.data.undoId : null;
    const patches =
      "undoId" in parsed.data
        ? getUndo(user.id, parsed.data.undoId)
        : changesToPatches(parsed.data.taskIds, parsed.data.changes);
    if (!patches) return NextResponse.json({ error: "Đã hết thời gian hoàn tác" }, { status: 410 });

    const { changed, unchanged, skipped, undoPatches } = await applyTaskPatches(user, patches);
    if (undoId) dropUndo(undoId);

    for (const projectId of new Set(changed.map((c) => c.projectId))) {
      publish(projectId, { type: "TASKS_BULK_CHANGED", actorId: user.id });
    }

    // Hoàn tác không gửi thông báo mới. Giống sửa từng task: đã báo giao việc thì không báo đổi trạng thái.
    if (!undoId) {
      notifyTasksAssignedBulk({
        assignments: changed.map((c) => ({ taskId: c.taskId, assigneeId: c.newAssigneeId, projectId: c.projectId })),
        actorId: user.id,
        source: "bulk",
      });
      notifyTasksStatusChangedBulk({ changes: changed.filter((c) => !c.newAssigneeId), actorId: user.id });
    }

    const response: BulkUpdateResponse = {
      updated: changed.map((c) => c.taskId),
      unchanged,
      skipped,
      undoId: undoId ? null : saveUndo(user.id, undoPatches),
    };
    return NextResponse.json(response);
  } catch (err: unknown) {
    return errorResponse(err, "PATCH");
  }
}

/** DELETE /api/tasks/bulk — { taskIds }: xóa vĩnh viễn, cần quyền tasks.delete ở dự án của từng task */
export async function DELETE(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const limited = limitRequests(user.id, "delete");
    if (limited) return limited;

    const body = await req.json().catch(() => null);
    const parsed = deleteSchema.safeParse(body);
    if (!parsed.success) return invalidResponse(body);

    const { deleted, skipped, projectIds } = await deleteTasks(user, parsed.data.taskIds);
    for (const projectId of projectIds) publish(projectId, { type: "TASKS_BULK_CHANGED", actorId: user.id });

    const response: BulkDeleteResponse = { deleted, skipped };
    return NextResponse.json(response);
  } catch (err: unknown) {
    return errorResponse(err, "DELETE");
  }
}
