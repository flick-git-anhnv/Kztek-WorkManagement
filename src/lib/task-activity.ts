import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import { publish } from "@/lib/bus";
import { priorityMeta, statusMeta, typeMeta } from "@/lib/constants";
import { canEditTask } from "@/lib/permissions";
import { notifyTaskAssigned, notifyTaskStatusChanged } from "@/lib/notifications";
import {
  TASK_STATUS_VALUES,
  parseOptionalDateInput,
  resolveTaskLifecycleTransition,
} from "@/lib/task-lifecycle";

export const TASK_ACTIVITY_ACTIONS = {
  CREATED: "CREATED",
  STATUS_CHANGED: "STATUS_CHANGED",
  ASSIGNED: "ASSIGNED",
  UPDATED: "UPDATED",
  SUBTASK_ADDED: "SUBTASK_ADDED",
  SUBTASK_COMPLETED: "SUBTASK_COMPLETED",
  SUBTASK_REOPENED: "SUBTASK_REOPENED",
  SUBTASK_DELETED: "SUBTASK_DELETED",
  ATTACHMENT_ADDED: "ATTACHMENT_ADDED",
  ATTACHMENT_REMOVED: "ATTACHMENT_REMOVED",
  COMMENTED: "COMMENTED",
} as const;

export const TASK_INCLUDE = {
  assignee: { select: { id: true, name: true, avatarColor: true } },
  labels: { include: { label: true } },
  subtasks: { orderBy: { id: "asc" as const } },
  attachments: true,
  _count: { select: { comments: true } },
} as const;

export const optionalNullableDateSchema = z
  .string()
  .nullable()
  .optional()
  .refine(
    (val) => {
      if (val === undefined || val === null || val.trim() === "") return true;
      return !Number.isNaN(new Date(val).getTime());
    },
    { message: "Định dạng ngày giờ không hợp lệ" }
  );

export const TASK_UPDATE_SCHEMA = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(5000).nullable().optional(),
  type: z.enum(["TASK", "STORY", "BUG", "EPIC"]).optional(),
  status: z.enum(TASK_STATUS_VALUES).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  storyPoints: z.number().int().min(0).max(100).nullable().optional(),
  assigneeId: z.string().nullable().optional(),
  sprintId: z.string().nullable().optional(),
  contactName: z.string().nullable().optional(),
  contactPhone: z.string().nullable().optional(),
  cancelReason: z.string().max(2000).nullable().optional(),
  startedAt: z
    .string()
    .nullable()
    .optional()
    .refine((val) => parseOptionalDateInput(val, "Ngày bắt đầu thực hiện").ok, {
      message: "Ngày bắt đầu thực hiện không hợp lệ",
    }),
  startDate: z
    .string()
    .nullable()
    .optional()
    .refine((val) => parseOptionalDateInput(val, "Ngày bắt đầu thực hiện").ok, {
      message: "Ngày bắt đầu thực hiện không hợp lệ",
    }),
  dueDate: z
    .string()
    .nullable()
    .optional()
    .refine(
      (val) => {
        if (val === undefined || val === null || val.trim() === "") return true;
        return !Number.isNaN(new Date(val).getTime());
      },
      { message: "Ngày hạn chót không hợp lệ" }
    ),
  labelIds: z.array(z.string()).optional(),
  position: z.number().optional(),
});

export type TaskUpdateInput = z.infer<typeof TASK_UPDATE_SCHEMA>;

/**
 * Xác thực người dùng từ request (Cookie hoặc Bearer JWT) và trả về 401 JSON
 * thay vì throw Response không được Next.js Route Handler tự bắt.
 */
export async function requireAuthUser(req?: Request | null) {
  const user = await getSessionUser(req);
  if (!user) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 }),
    };
  }
  return { ok: true as const, user };
}

/**
 * Kiểm tra quyền truy cập task trong dự án (hỗ trợ ADMIN hệ thống, chặn VIEWER khi sửa,
 * và ngăn chặn cross-project IDOR bằng cách xác minh task thuộc projectId).
 */
export async function requireProjectTaskAccess(
  user: SessionUser,
  projectId: string,
  taskId: string,
  opts?: { requireEdit?: boolean }
) {
  const [member, task] = await Promise.all([
    prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: user.id } },
    }),
    prisma.task.findFirst({ where: { id: taskId, projectId } }),
  ]);

  if (!member && user.role !== "ADMIN") {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 }),
    };
  }

  if (!task) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Không tìm thấy task" }, { status: 404 }),
    };
  }

  if (opts?.requireEdit && member && !canEditTask(member.role) && user.role !== "ADMIN") {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "Người xem (Viewer) không có quyền chỉnh sửa task" },
        { status: 403 }
      ),
    };
  }

  return { ok: true as const, member, task };
}

function normText(v?: string | null): string {
  return (v ?? "").trim();
}

function normOptStr(v?: string | null): string | null {
  const trimmed = (v ?? "").trim();
  return trimmed ? trimmed : null;
}

function truncateText(text: string, max = 80): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function toDateKey(v?: Date | string | null): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v === "string" && v.trim() === "") return null;
  const date = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function formatDateKeyVi(key: string | null): string {
  if (!key) return "Chưa đặt";
  const [y, m, d] = key.split("-");
  if (!y || !m || !d) return key;
  return `${d}/${m}/${y}`;
}

function toDateTimeMinuteKey(v?: Date | string | null): string | null {
  if (v === undefined || v === null) return null;
  const date = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 16);
}

function formatDateTimeVi(v?: Date | string | null): string {
  if (!v) return "Chưa đặt";
  const date = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(date.getTime())) return "Chưa đặt";
  return date.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatPoints(points: number | null | undefined): string {
  return points !== null && points !== undefined ? String(points) : "Chưa có";
}


/**
 * Chuẩn hóa tên tệp đính kèm khi ghi Activity (1 tệp hoặc nhiều tệp).
 */
export function buildAttachmentAddedDetail(fileNames: string[]): string {
  if (fileNames.length <= 1) {
    return `đã đính kèm tệp ${fileNames[0] ?? "không rõ"}`;
  }
  const preview = fileNames.slice(0, 3).join(", ");
  const moreSuffix = fileNames.length > 3 ? ` và ${fileNames.length - 3} tệp khác` : "";
  return `đã đính kèm ${fileNames.length} tệp (${preview}${moreSuffix})`;
}

/**
 * Cập nhật task kèm diff chính xác từng trường để ghi Activity nguyên tử,
 * tránh log giả cho các trường không đổi (như dueDate YYYY-MM-DD hay description rỗng).
 */
export async function executeTaskPatch(params: {
  user: SessionUser;
  projectId: string;
  taskId: string;
  data: TaskUpdateInput;
}) {
  const { user, projectId, taskId, data: d } = params;

  const task = await prisma.task.findFirst({
    where: { id: taskId, projectId },
    include: {
      labels: {
        include: {
          label: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!task) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: "Không tìm thấy task" }, { status: 404 }),
    };
  }

  const rawStartedAt = d.startedAt !== undefined ? d.startedAt : d.startDate;
  const parsedStartedAt = parseOptionalDateInput(rawStartedAt, "Ngày bắt đầu thực hiện");
  if (!parsedStartedAt.ok) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: parsedStartedAt.error }, { status: 400 }),
    };
  }

  const lifecycle = resolveTaskLifecycleTransition({
    mode: "UPDATE",
    currentStatus: task.status,
    currentStartedAt: task.startedAt,
    currentCancelledAt: task.cancelledAt,
    currentCancelReason: task.cancelReason,
    currentCompletedAt: task.completedAt,
    nextStatus: d.status,
    nextStartedAt: parsedStartedAt.value,
    nextCancelReason: d.cancelReason,
  });

  if (!lifecycle.ok) {
    return {
      ok: false as const,
      response: NextResponse.json({ error: lifecycle.error }, { status: lifecycle.status }),
    };
  }

  const activityEntries: { actorId: string; action: string; detail: string }[] = [];

  // 1. Tiêu đề
  if (d.title !== undefined) {
    const prevTitle = normText(task.title);
    const nextTitle = normText(d.title);
    if (nextTitle && nextTitle !== prevTitle) {
      activityEntries.push({
        actorId: user.id,
        action: TASK_ACTIVITY_ACTIONS.UPDATED,
        detail: `đổi tiêu đề từ "${truncateText(prevTitle)}" sang "${truncateText(nextTitle)}"`,
      });
    }
  }

  // 2. Mô tả chi tiết
  if (d.description !== undefined) {
    const prevDesc = normText(task.description);
    const nextDesc = normText(d.description);
    if (nextDesc !== prevDesc) {
      activityEntries.push({
        actorId: user.id,
        action: TASK_ACTIVITY_ACTIONS.UPDATED,
        detail: nextDesc ? "đã cập nhật mô tả chi tiết" : "đã xóa mô tả chi tiết",
      });
    }
  }

  // 3. Loại công việc
  if (d.type !== undefined && d.type !== task.type) {
    activityEntries.push({
      actorId: user.id,
      action: TASK_ACTIVITY_ACTIONS.UPDATED,
      detail: `đổi loại công việc từ ${typeMeta(task.type).label} sang ${typeMeta(d.type).label}`,
    });
  }

  // 4. Trạng thái & Lý do hủy
  if (lifecycle.statusChanged) {
    let statusDetail = `chuyển trạng thái từ ${statusMeta(task.status).label} sang ${statusMeta(lifecycle.status).label}`;
    if (lifecycle.status === "CANCELLED") {
      statusDetail = `chuyển trạng thái từ ${statusMeta(task.status).label} sang Đã hủy (Lý do: ${truncateText(lifecycle.cancelReason ?? "", 120)})`;
    } else if (lifecycle.restoredFromCancelled) {
      statusDetail = `chuyển trạng thái từ Đã hủy sang ${statusMeta(lifecycle.status).label} (khôi phục công việc)`;
    }
    activityEntries.push({
      actorId: user.id,
      action: TASK_ACTIVITY_ACTIONS.STATUS_CHANGED,
      detail: statusDetail,
    });
  } else if (
    lifecycle.status === "CANCELLED" &&
    d.cancelReason !== undefined &&
    normText(lifecycle.cancelReason) !== normText(task.cancelReason)
  ) {
    activityEntries.push({
      actorId: user.id,
      action: TASK_ACTIVITY_ACTIONS.UPDATED,
      detail: `cập nhật lý do hủy: "${truncateText(lifecycle.cancelReason ?? "", 120)}"`,
    });
  }

  // 4b. Ngày bắt đầu thực hiện
  const prevStartedKey = toDateTimeMinuteKey(task.startedAt);
  const nextStartedKey = toDateTimeMinuteKey(lifecycle.startedAt);
  if (prevStartedKey !== nextStartedKey) {
    let startedDetail = "";
    if (lifecycle.autoFilledStartedAt) {
      startedDetail = `tự động ghi nhận ngày bắt đầu thực hiện (${formatDateTimeVi(lifecycle.startedAt)})`;
    } else if (!task.startedAt && lifecycle.startedAt) {
      startedDetail = `đặt ngày bắt đầu thực hiện (${formatDateTimeVi(lifecycle.startedAt)})`;
    } else if (task.startedAt && !lifecycle.startedAt) {
      startedDetail = "đã xóa ngày bắt đầu thực hiện";
    } else {
      startedDetail = `đổi ngày bắt đầu thực hiện từ ${formatDateTimeVi(task.startedAt)} sang ${formatDateTimeVi(lifecycle.startedAt)}`;
    }
    activityEntries.push({
      actorId: user.id,
      action: TASK_ACTIVITY_ACTIONS.UPDATED,
      detail: startedDetail,
    });
  }

  // 5. Độ ưu tiên
  if (d.priority !== undefined && d.priority !== task.priority) {
    activityEntries.push({
      actorId: user.id,
      action: TASK_ACTIVITY_ACTIONS.UPDATED,
      detail: `đổi độ ưu tiên từ ${priorityMeta(task.priority).label} sang ${priorityMeta(d.priority).label}`,
    });
  }

  // 6. Điểm ước lượng
  if (d.storyPoints !== undefined && d.storyPoints !== task.storyPoints) {
    activityEntries.push({
      actorId: user.id,
      action: TASK_ACTIVITY_ACTIONS.UPDATED,
      detail: `đổi điểm ước lượng từ ${formatPoints(task.storyPoints)} sang ${formatPoints(d.storyPoints)}`,
    });
  }

  // 7. Người thực hiện
  const nextAssigneeId =
    d.assigneeId === undefined ? undefined : d.assigneeId === "" ? null : d.assigneeId;
  const assigneeChanged =
    nextAssigneeId !== undefined && nextAssigneeId !== task.assigneeId;

  if (assigneeChanged) {
    const ids = [task.assigneeId, nextAssigneeId].filter((id): id is string => Boolean(id));
    const users = ids.length
      ? await prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u.name]));

    if (nextAssigneeId && !userMap.has(nextAssigneeId)) {
      return {
        ok: false as const,
        response: NextResponse.json({ error: "Người thực hiện không tồn tại" }, { status: 400 }),
      };
    }

    const oldName = task.assigneeId ? userMap.get(task.assigneeId) ?? "Không rõ" : null;
    const newName = nextAssigneeId ? userMap.get(nextAssigneeId) ?? "Không rõ" : null;

    let detail = "";
    if (!nextAssigneeId) {
      detail = "đã bỏ người thực hiện";
    } else if (!task.assigneeId) {
      detail = `giao task cho ${newName}`;
    } else {
      detail = `đổi người thực hiện từ ${oldName} sang ${newName}`;
    }

    activityEntries.push({
      actorId: user.id,
      action: TASK_ACTIVITY_ACTIONS.ASSIGNED,
      detail,
    });
  }

  // 8. Hạn chót (chuẩn hóa về YYYY-MM-DD để tránh lệch timezone/00:00:00Z gây diff giả)
  const newDueKey = d.dueDate !== undefined ? toDateKey(d.dueDate) : undefined;
  if (d.dueDate !== undefined) {
    const oldDueKey = toDateKey(task.dueDate);
    if (newDueKey !== oldDueKey) {
      const fromText = formatDateKeyVi(oldDueKey);
      const toText = newDueKey ? formatDateKeyVi(newDueKey) : "Bỏ hạn chót";
      activityEntries.push({
        actorId: user.id,
        action: TASK_ACTIVITY_ACTIONS.UPDATED,
        detail: `đổi hạn chót từ ${fromText} sang ${toText}`,
      });
    }
  }

  // 9. Sprint
  const nextSprintId =
    d.sprintId === undefined ? undefined : d.sprintId === "" ? null : d.sprintId;
  const sprintChanged = nextSprintId !== undefined && nextSprintId !== task.sprintId;

  if (sprintChanged) {
    const sprintIds = [task.sprintId, nextSprintId].filter((id): id is string => Boolean(id));
    const sprints = sprintIds.length
      ? await prisma.sprint.findMany({
          where: { id: { in: sprintIds }, projectId },
          select: { id: true, name: true },
        })
      : [];
    const sprintMap = new Map(sprints.map((s) => [s.id, s.name]));

    if (nextSprintId && !sprintMap.has(nextSprintId)) {
      return {
        ok: false as const,
        response: NextResponse.json(
          { error: "Sprint không tồn tại trong dự án" },
          { status: 400 }
        ),
      };
    }

    const oldSprintName = task.sprintId ? sprintMap.get(task.sprintId) : null;
    const newSprintName = nextSprintId ? sprintMap.get(nextSprintId) : null;

    const detail = nextSprintId
      ? `chuyển sang sprint ${newSprintName}`
      : oldSprintName
        ? `đưa về Backlog (bỏ khỏi sprint ${oldSprintName})`
        : "đưa về Backlog";

    activityEntries.push({
      actorId: user.id,
      action: TASK_ACTIVITY_ACTIONS.UPDATED,
      detail,
    });
  }

  // 10. Nhãn phân loại
  let labelsChanged = false;
  let nextLabelIds: string[] = [];
  if (d.labelIds !== undefined) {
    nextLabelIds = Array.from(new Set(d.labelIds));
    const oldLabelMap = new Map(task.labels.map((tl) => [tl.labelId, tl.label.name]));
    const oldSet = new Set(oldLabelMap.keys());
    const nextSet = new Set(nextLabelIds);

    const addedIds = nextLabelIds.filter((id) => !oldSet.has(id));
    const removedIds = Array.from(oldSet).filter((id) => !nextSet.has(id));
    labelsChanged = addedIds.length > 0 || removedIds.length > 0;

    if (labelsChanged) {
      const addedLabels = addedIds.length
        ? await prisma.label.findMany({
            where: { id: { in: addedIds }, projectId },
            select: { id: true, name: true },
          })
        : [];

      if (addedLabels.length !== addedIds.length) {
        return {
          ok: false as const,
          response: NextResponse.json({ error: "Nhãn không thuộc dự án này" }, { status: 400 }),
        };
      }

      const addedNames = addedLabels.map((l) => l.name);
      const removedNames = removedIds
        .map((id) => oldLabelMap.get(id))
        .filter((name): name is string => Boolean(name));

      const parts: string[] = [];
      if (addedNames.length > 0) parts.push(`thêm ${addedNames.join(", ")}`);
      if (removedNames.length > 0) parts.push(`gỡ ${removedNames.join(", ")}`);

      if (parts.length > 0) {
        activityEntries.push({
          actorId: user.id,
          action: TASK_ACTIVITY_ACTIONS.UPDATED,
          detail: `cập nhật nhãn: ${parts.join(", ")}`,
        });
      }
    }
  }

  // 11. Người liên hệ & SĐT (gom 1 entry nếu ít nhất 1 trong 2 thay đổi)
  const prevContactName = normOptStr(task.contactName);
  const prevContactPhone = normOptStr(task.contactPhone);
  const nextContactName =
    d.contactName === undefined ? prevContactName : normOptStr(d.contactName);
  const nextContactPhone =
    d.contactPhone === undefined ? prevContactPhone : normOptStr(d.contactPhone);

  if (nextContactName !== prevContactName || nextContactPhone !== prevContactPhone) {
    const info = [nextContactName, nextContactPhone].filter(Boolean).join(" - ");
    activityEntries.push({
      actorId: user.id,
      action: TASK_ACTIVITY_ACTIONS.UPDATED,
      detail: info ? `cập nhật người liên hệ (${info})` : "đã xóa thông tin người liên hệ",
    });
  }

  const updated = await prisma.task.update({
    where: { id: taskId },
    data: {
      title: d.title,
      description:
        d.description === undefined
          ? undefined
          : d.description === null || d.description.trim() === ""
            ? null
            : d.description,
      type: d.type,
      status: lifecycle.status,
      priority: d.priority,
      storyPoints: d.storyPoints,
      assigneeId: nextAssigneeId,
      sprintId: nextSprintId,
      contactName: d.contactName === undefined ? undefined : nextContactName,
      contactPhone: d.contactPhone === undefined ? undefined : nextContactPhone,
      dueDate:
        d.dueDate === undefined
          ? undefined
          : newDueKey
            ? new Date(d.dueDate!.trim())
            : null,
      startedAt: lifecycle.startedAt,
      position: d.position,
      completedAt: lifecycle.completedAt,
      cancelledAt: lifecycle.cancelledAt,
      cancelReason: lifecycle.cancelReason,
      ...(labelsChanged
        ? { labels: { deleteMany: {}, create: nextLabelIds.map((labelId) => ({ labelId })) } }
        : {}),
      ...(activityEntries.length ? { activity: { create: activityEntries } } : {}),
    },
    include: TASK_INCLUDE,
  });

  publish(projectId, { type: "TASK_CHANGED", taskId, actorId: user.id });

  // Gửi thông báo & Email nếu có phân công người mới hoặc đổi trạng thái
  if (nextAssigneeId && nextAssigneeId !== task.assigneeId) {
    notifyTaskAssigned({
      taskId,
      assigneeId: nextAssigneeId,
      actorId: user.id,
      projectId,
    });
  } else if (d.status && d.status !== task.status) {
    notifyTaskStatusChanged({
      taskId,
      actorId: user.id,
      oldStatus: task.status,
      newStatus: d.status,
      projectId,
    });
  }

  return { ok: true as const, task: updated };
}
