import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { publish } from "@/lib/bus";
import { canCreateTask } from "@/lib/permissions";
import { notifyTaskAssigned } from "@/lib/notifications";
import { checkUserPermission } from "@/lib/permissions-server";
import { TASK_INCLUDE, requireAuthUser } from "@/lib/task-activity";
import {
  TASK_STATUS_VALUES,
  parseOptionalDateInput,
  resolveTaskLifecycleTransition,
} from "@/lib/task-lifecycle";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const user = await requireUser(_req);
  const { projectId } = await params;

  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: user.id } },
  });
  if (!member && user.role !== "ADMIN") return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });

  const [project, tasks, sprints, labels, members] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId } }),
    prisma.task.findMany({
      where: { projectId },
      include: TASK_INCLUDE,
      orderBy: { position: "asc" },
    }),
    prisma.sprint.findMany({ where: { projectId }, orderBy: { createdAt: "asc" } }),
    prisma.label.findMany({ where: { projectId }, orderBy: { name: "asc" } }),
    prisma.projectMember.findMany({
      where: { projectId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarColor: true,
            title: true,
            team: { select: { id: true, name: true, code: true, color: true } },
          },
        },
      },
    }),
  ]);

  if (!project) return NextResponse.json({ error: "Không tìm thấy project" }, { status: 404 });

  return NextResponse.json({
    project,
    tasks,
    sprints,
    labels,
    members,
    currentRole: member?.role ?? (user.role === "ADMIN" ? "OWNER" : "MEMBER"),
  });
}

const createTaskSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(5000).optional(),
  type: z.enum(["TASK", "STORY", "BUG", "EPIC"]).default("TASK"),
  status: z.enum(TASK_STATUS_VALUES).default("TODO"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  storyPoints: z.number().int().min(0).max(100).nullable().optional(),
  assigneeId: z.string().nullable().optional(),
  sprintId: z.string().nullable().optional(),
  contactName: z.string().nullable().optional(),
  contactPhone: z.string().nullable().optional(),
  cancelReason: z.string().max(2000).nullable().optional(),
  startedAt: z.string().nullable().optional(),
  startDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  labelIds: z.array(z.string()).optional(),
  subtasks: z
    .union([
      z.array(z.string()),
      z.array(z.object({ title: z.string() })),
    ])
    .optional(),
  attachments: z
    .array(
      z.object({
        fileName: z.string(),
        fileUrl: z.string(),
        fileType: z.string().optional().default("other"),
        fileSize: z.number().nullable().optional(),
        mimeType: z.string().nullable().optional(),
      })
    )
    .optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    const auth = await requireAuthUser(req);
    if (!auth.ok) return auth.response;
    const { user } = auth;
    const { projectId } = await params;

    const permCheck = await checkUserPermission(user.id, "tasks.create", projectId, user.role);
    if (!permCheck.allowed) {
      return NextResponse.json({ error: permCheck.reason || "Bạn không có quyền tạo công việc mới" }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const parsed = createTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dữ liệu task không hợp lệ" }, { status: 400 });
    }
    const d = parsed.data;

    const rawStartedAt = d.startedAt !== undefined ? d.startedAt : d.startDate;
    const parsedStartedAt = parseOptionalDateInput(rawStartedAt, "Ngày bắt đầu thực hiện");
    if (!parsedStartedAt.ok) {
      return NextResponse.json({ error: parsedStartedAt.error }, { status: 400 });
    }
    const parsedDueDate = parseOptionalDateInput(d.dueDate, "Ngày hạn chót");
    if (!parsedDueDate.ok) {
      return NextResponse.json({ error: parsedDueDate.error }, { status: 400 });
    }

    const lifecycle = resolveTaskLifecycleTransition({
      mode: "CREATE",
      currentStatus: null,
      currentStartedAt: null,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: d.status,
      nextStartedAt: parsedStartedAt.value,
      nextCancelReason: d.cancelReason,
    });
    if (!lifecycle.ok) {
      return NextResponse.json({ error: lifecycle.error }, { status: lifecycle.status });
    }

    const createdDetail =
      lifecycle.status === "CANCELLED"
        ? `đã tạo task ở trạng thái Đã hủy (Lý do: ${lifecycle.cancelReason})`
        : lifecycle.autoFilledStartedAt
          ? "đã tạo task này (tự động ghi nhận ngày bắt đầu thực hiện)"
          : "đã tạo task này";

    // Đảm bảo tính nguyên tử (Atomic) khi sinh Task.number và vị trí (position)
    // Bọc trong transaction có retry tối đa 10 lần nếu gặp xung đột mã P2002 khi có nhiều tác vụ đồng thời (G0-6)
    const maxAttempts = 10;
    let attempt = 0;
    let task: any = null;

    while (attempt < maxAttempts) {
      try {
        task = await prisma.$transaction(async (tx) => {
          const [lastTask, maxPos] = await Promise.all([
            tx.task.findFirst({
              where: { projectId },
              orderBy: { number: "desc" },
              select: { number: true },
            }),
            tx.task.aggregate({
              where: { projectId, status: lifecycle.status },
              _max: { position: true },
            }),
          ]);

          const nextNumber = (lastTask?.number ?? 0) + 1;
          const nextPosition = (maxPos._max.position ?? 0) + 1000;

          return tx.task.create({
            data: {
              projectId,
              number: nextNumber,
              title: d.title,
              description: d.description,
              type: d.type,
              status: lifecycle.status,
              priority: d.priority,
              storyPoints: d.storyPoints ?? null,
              assigneeId: d.assigneeId,
              creatorId: user.id,
              contactName: d.contactName ?? null,
              contactPhone: d.contactPhone ?? null,
              sprintId: d.sprintId,
              dueDate: parsedDueDate.value ?? null,
              startedAt: lifecycle.startedAt,
              position: nextPosition,
              completedAt: lifecycle.completedAt,
              cancelledAt: lifecycle.cancelledAt,
              cancelReason: lifecycle.cancelReason,
              labels: d.labelIds?.length
                ? { create: d.labelIds.map((labelId) => ({ labelId })) }
                : undefined,
              subtasks: d.subtasks?.length
                ? {
                    create: d.subtasks.map((item) =>
                      typeof item === "string" ? { title: item } : { title: item.title }
                    ),
                  }
                : undefined,
              attachments: d.attachments?.length
                ? {
                    create: d.attachments.map((att) => ({
                      fileName: att.fileName,
                      fileUrl: att.fileUrl,
                      fileType: att.fileType || "other",
                      fileSize: att.fileSize ?? null,
                      mimeType: att.mimeType ?? null,
                      projectId,
                      uploaderId: user.id,
                    })),
                  }
                : undefined,
              activity: { create: { actorId: user.id, action: "CREATED", detail: createdDetail } },
            },
            include: TASK_INCLUDE,
          });
        });
        break; // Thành công -> thoát retry
      } catch (err: any) {
        if (err?.code === "P2002" && attempt < maxAttempts - 1) {
          attempt++;
          // Chờ ngẫu nhiên với exponential/jitter backoff trước khi retry (30-100ms)
          await new Promise((resolve) => setTimeout(resolve, Math.random() * 50 + 25 * attempt));
          continue;
        }
        throw err;
      }
    }

    if (!task) {
      return NextResponse.json({ error: "Không thể tạo task sau nhiều lần thử" }, { status: 500 });
    }

    publish(projectId, { type: "TASK_CREATED", taskId: task.id, actorId: user.id });

    // Gửi thông báo & Email giao việc nếu có người nhận
    if (task.assigneeId) {
      notifyTaskAssigned({
        taskId: task.id,
        assigneeId: task.assigneeId,
        actorId: user.id,
        projectId,
      });
    }

    return NextResponse.json({ task }, { status: 201 });
  } catch (err: any) {
    console.error("POST /api/projects/[projectId]/tasks error:", err);
    return NextResponse.json(
      { error: err.message || "Đã xảy ra lỗi khi tạo công việc mới" },
      { status: 500 }
    );
  }
}
