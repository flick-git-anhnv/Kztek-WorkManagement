import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { publish } from "@/lib/bus";
import { checkUserPermission } from "@/lib/permissions-server";
import { notifyTasksAssignedBulk, sendNotification } from "@/lib/notifications";
import { checkRateLimit, createRateLimitResponse } from "@/lib/rate-limit";
import { isViewer } from "@/lib/permissions";
import { LABEL_COLORS } from "@/lib/constants";
import { IMPORT_LIMITS, normalizeName } from "@/lib/import/mapping";
import {
  buildImportSummary,
  checkImportLimits,
  formatImportResultMessage,
  validateImport,
  type ImportApiResponse,
  type ImportContext,
  type ImportValidation,
  type RawSprintRow,
  type RawTaskRow,
  type ValidatedSprintRow,
  type ValidatedTaskRow,
} from "@/lib/import/validate";

// Ô dữ liệu từ file: chuỗi / số / trống. Độ dài từng ô do validate.ts kiểm tra (chỉ dòng đó bị lỗi);
// tổng dung lượng request bị chặn ở readLimitedJson.
const cell = z.union([z.string(), z.number(), z.null()]).optional();

const sprintRowSchema = z.object({
  row: z.number().int().min(1),
  name: cell,
  goal: cell,
  startDate: cell,
  endDate: cell,
  status: cell,
});

const taskRowSchema = z.object({
  row: z.number().int().min(1),
  title: cell,
  description: cell,
  type: cell,
  status: cell,
  priority: cell,
  storyPoints: cell,
  assignee: cell,
  sprint: cell,
  dueDate: cell,
  labels: cell,
  subtasks: cell,
  contactName: cell,
  contactPhone: cell,
});

const importSchema = z.object({
  fileName: z.string().min(1).max(255),
  dryRun: z.boolean().default(true),
  // Giới hạn cứng (+1 để vẫn báo lỗi thân thiện ở checkImportLimits khi vượt)
  sprints: z.array(sprintRowSchema).max(IMPORT_LIMITS.maxSprints + 1).default([]),
  tasks: z.array(taskRowSchema).max(IMPORT_LIMITS.maxTasks + 1).default([]),
});

/** Đọc JSON, dừng ngay khi vượt giới hạn (không tin Content-Length). undefined = quá lớn, null = không phải JSON */
async function readLimitedJson(req: NextRequest, maxBytes: number): Promise<unknown> {
  const reader = req.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

// Bỏ phần data nội bộ trước khi trả về client
const publicSprintRow = (row: ValidatedSprintRow) => ({ ...row, data: undefined });
const publicTaskRow = (row: ValidatedTaskRow) => ({ ...row, data: undefined });

/** Dữ liệu dự án cần để kiểm tra — đọc trong transaction khi ghi thật */
async function loadImportContext(
  db: Tx | typeof prisma,
  projectId: string,
  projectKey: string,
  perms: string[]
): Promise<ImportContext> {
  const [sprints, tasks, labels, members] = await Promise.all([
    db.sprint.findMany({
      where: { projectId },
      select: { id: true, name: true, goal: true, status: true, startDate: true, endDate: true },
      orderBy: { createdAt: "asc" },
    }),
    db.task.findMany({ where: { projectId }, select: { id: true, number: true, title: true, sprintId: true } }),
    db.label.findMany({ where: { projectId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.projectMember.findMany({
      where: { projectId },
      select: { user: { select: { id: true, name: true, email: true, isActive: true } } },
    }),
  ]);
  return {
    projectKey,
    sprints,
    tasks,
    labels,
    // Chỉ giao việc cho tài khoản đang hoạt động
    members: members.filter((m) => m.user.isActive).map((m) => ({ userId: m.user.id, name: m.user.name, email: m.user.email })),
    canCreateTask: perms.includes("tasks.create"),
    canCreateSprint: perms.includes("sprints.create"),
    canManageSprint: perms.includes("sprints.manage"),
  };
}

/**
 * POST /api/projects/[projectId]/import
 * Body: { fileName, sprints[], tasks[], dryRun } — mỗi dòng mang số dòng gốc trong file.
 * - dryRun=true : chỉ kiểm tra & phân loại.
 * - dryRun=false: server kiểm tra lại từ đầu rồi ghi trong 1 transaction: nhãn -> sprint -> task -> Activity.
 *   Dòng lỗi / trùng bị bỏ qua; KHÔNG cập nhật task đã có.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    const user = await requireUser(req);
    const { projectId } = await params;

    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true, key: true, name: true },
    });
    if (!project) return NextResponse.json({ error: "Không tìm thấy dự án" }, { status: 404 });

    // Ai tạo được task / sprint thì import được loại đó (thiếu quyền loại nào thì chỉ các dòng loại đó bị lỗi)
    const permCheck = await checkUserPermission(user.id, "tasks.create", projectId, user.role);
    const perms = permCheck.permissions;
    // Phải thuộc dự án và không phải Viewer — quyền theo vai trò hệ thống không đủ để ghi vào dự án khác
    if (!permCheck.projectRole) {
      return NextResponse.json({ error: "Không có quyền truy cập dự án này" }, { status: 403 });
    }
    if (isViewer(permCheck.projectRole)) {
      return NextResponse.json({ error: "Người xem (Viewer) không thể import công việc" }, { status: 403 });
    }
    if (!perms.includes("tasks.create") && !perms.includes("sprints.create")) {
      return NextResponse.json({ error: "Bạn không có quyền tạo task hoặc sprint trong dự án này" }, { status: 403 });
    }

    const body = await readLimitedJson(req, IMPORT_LIMITS.maxPayloadBytes);
    if (body === undefined) {
      return NextResponse.json({ error: "Dữ liệu trong file quá lớn. Hãy tách thành nhiều file nhỏ hơn." }, { status: 413 });
    }
    const parsed = importSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dữ liệu import không hợp lệ hoặc vượt giới hạn" }, { status: 400 });
    }
    const { fileName, dryRun } = parsed.data;
    const input = { sprints: parsed.data.sprints as RawSprintRow[], tasks: parsed.data.tasks as RawTaskRow[] };

    const limitError = checkImportLimits(input.tasks.length, input.sprints.length);
    if (limitError) return NextResponse.json({ error: limitError }, { status: 400 });
    if (input.tasks.length === 0 && input.sprints.length === 0) {
      return NextResponse.json({ error: "File không có dòng dữ liệu nào." }, { status: 400 });
    }

    // Rate-limit theo user: kiểm tra thoải mái hơn ghi thật
    const rl = checkRateLimit(`import:${dryRun ? "check" : "write"}:${user.id}`, {
      windowMs: 60 * 1000,
      maxRequests: dryRun ? 30 : 5,
    });
    if (!rl.success) {
      const seconds = Math.ceil(rl.resetMs / 1000);
      return createRateLimitResponse(`Bạn đang import quá nhanh. Vui lòng thử lại sau ${seconds} giây.`, rl);
    }

    if (dryRun) {
      const ctx = await loadImportContext(prisma, projectId, project.key, perms);
      const validation = validateImport(input, ctx);
      return NextResponse.json(buildResponse(validation, { dryRun: true, fileName, project }));
    }

    // ===== Ghi thật: 1 transaction, retry toàn bộ khi trùng số task (P2002) do tạo task đồng thời =====
    const maxAttempts = 5;
    let outcome: Awaited<ReturnType<typeof writeImport>> | null = null;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        outcome = await prisma.$transaction((tx) => writeImport(tx, { projectId, project, perms, input, actorId: user.id }), {
          maxWait: 10000,
          timeout: 60000,
        });
        break;
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        if (code === "P2002" && attempt < maxAttempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, Math.random() * 80 + 40 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }
    if (!outcome) {
      return NextResponse.json({ error: "Không cấp được số task sau nhiều lần thử. Vui lòng thử lại." }, { status: 409 });
    }

    const { validation, createdTasks, createdSprintCount, createdLabelCount } = outcome;

    // ===== Sau khi ghi: realtime, thông báo gộp cho người được giao, thông báo kết quả cho người import =====
    if (createdSprintCount > 0) publish(projectId, { type: "SPRINT_CHANGED", actorId: user.id });
    if (createdTasks.length > 0) {
      publish(projectId, { type: "TASKS_IMPORTED", actorId: user.id, count: createdTasks.length });
    }

    const assignedUsers = notifyTasksAssignedBulk({
      assignments: createdTasks.map((t) => ({ taskId: t.id, assigneeId: t.assigneeId })),
      actorId: user.id,
      projectId,
      source: "import",
    });

    const summary = buildImportSummary(validation.sprints, validation.tasks, createdLabelCount, assignedUsers);
    const errorRows = summary.tasks.errors + summary.sprints.errors;
    sendNotification({
      userId: user.id,
      actorId: user.id,
      allowSelf: true,
      type: "IMPORT_RESULT",
      title: `Import hoàn tất — "${fileName}"${errorRows ? ` · ${errorRows} dòng lỗi` : ""}`,
      message: formatImportResultMessage(summary),
      link: `/board?projects=${projectId}`,
    });

    return NextResponse.json(buildResponse({ ...validation, summary }, { dryRun: false, fileName, project }));
  } catch (err: unknown) {
    if (err instanceof Response) {
      return NextResponse.json({ error: "Unauthorized" }, { status: err.status || 401 });
    }
    console.error("POST /api/projects/[projectId]/import error:", err);
    // Không khẳng định "chưa ghi gì": kết nối DB có thể đứt đúng lúc commit. Client nhắc kiểm tra Board trước khi thử lại.
    return NextResponse.json({ error: "Lỗi hệ thống khi xử lý file." }, { status: 500 });
  }
}

// PostgreSQL giới hạn 32.767 tham số / câu lệnh
function chunks<T>(list: T[], size = 5000): T[][] {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
}

/** Ghi dữ liệu trong transaction (đọc lại dữ liệu dự án + kiểm tra lại từ đầu bằng tx) */
async function writeImport(
  tx: Tx,
  args: {
    projectId: string;
    project: { id: string; key: string; name: string };
    perms: string[];
    input: { sprints: RawSprintRow[]; tasks: RawTaskRow[] };
    actorId: string;
  }
) {
  const { projectId, project, perms, input, actorId } = args;
  // Các lần import cùng dự án chạy lần lượt: lần sau thấy dữ liệu lần trước nên phát hiện trùng đúng
  // (bấm 2 lần / 2 người import cùng file). Khóa tự nhả khi transaction kết thúc.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"import:" + projectId}))`;

  const ctx = await loadImportContext(tx, projectId, project.key, perms);
  const validation = validateImport(input, ctx);

  // 1) Nhãn mới (createMany + skipDuplicates: nhãn cùng tên vừa được tạo song song thì dùng lại)
  const labelIdByKey = new Map(ctx.labels.map((l) => [normalizeName(l.name), l.id]));
  let createdLabelCount = 0;
  if (validation.newLabels.length > 0) {
    const data = validation.newLabels.map((l, i) => ({
      projectId,
      name: l.name,
      color: LABEL_COLORS[i % LABEL_COLORS.length],
    }));
    for (const part of chunks(data)) {
      createdLabelCount += (await tx.label.createMany({ data: part, skipDuplicates: true })).count;
    }
    const rows = await tx.label.findMany({
      where: { projectId, name: { in: validation.newLabels.map((l) => l.name) } },
      select: { id: true, name: true },
    });
    for (const l of rows) labelIdByKey.set(normalizeName(l.name), l.id);
  }

  // 2) Sprint mới (≤ 50 -> tạo lần lượt để lấy id)
  const sprintIdByKey = new Map<string, string>();
  let createdSprintCount = 0;
  for (const s of validation.sprints) {
    if (s.result !== "NEW" || !s.data) continue;
    const sprint = await tx.sprint.create({
      data: {
        projectId,
        name: s.data.name,
        goal: s.data.goal,
        status: s.data.status,
        startDate: s.data.startDate ? new Date(s.data.startDate) : null,
        endDate: s.data.endDate ? new Date(s.data.endDate) : null,
      },
      select: { id: true },
    });
    sprintIdByKey.set(normalizeName(s.data.name), sprint.id);
    createdSprintCount++;
  }

  // 3) Task: cấp number liên tiếp + position theo từng cột trạng thái cho cả lô
  const toCreate = validation.tasks.filter((t) => t.result === "NEW" && t.data);
  const createdTasks: { id: string; number: number; assigneeId: string | null }[] = [];
  if (toCreate.length > 0) {
    const [lastTask, maxPositions] = await Promise.all([
      tx.task.findFirst({ where: { projectId }, orderBy: { number: "desc" }, select: { number: true } }),
      tx.task.groupBy({ by: ["status"], where: { projectId }, _max: { position: true } }),
    ]);
    let nextNumber = (lastTask?.number ?? 0) + 1;
    const posByStatus = new Map(maxPositions.map((g) => [g.status, g._max.position ?? 0]));
    const now = new Date();

    const planned = toCreate.map((t) => {
      const d = t.data!;
      const number = nextNumber++;
      const position = (posByStatus.get(d.status) ?? 0) + 1000;
      posByStatus.set(d.status, position);
      const sprintId = d.sprint
        ? "existingId" in d.sprint
          ? d.sprint.existingId
          : sprintIdByKey.get(d.sprint.newKey) ?? null
        : null;
      return { row: t, number, data: {
        projectId,
        number,
        title: d.title,
        description: d.description, // đã escape trong validate.ts (plainTextToDescription)
        type: d.type,
        status: d.status,
        priority: d.priority,
        storyPoints: d.storyPoints,
        assigneeId: d.assigneeId,
        creatorId: actorId,
        contactName: d.contactName,
        contactPhone: d.contactPhone,
        sprintId,
        dueDate: d.dueDate ? new Date(d.dueDate) : null,
        position,
        completedAt: d.status === "DONE" ? now : null,
      } };
    });

    const inserted = await tx.task.createManyAndReturn({
      data: planned.map((p) => p.data),
      select: { id: true, number: true, assigneeId: true },
    });
    // number là duy nhất trong dự án -> ghép kết quả theo number (không phụ thuộc thứ tự RETURNING)
    const idByNumber = new Map(inserted.map((t) => [t.number, t.id]));

    const taskLabels: { taskId: string; labelId: string }[] = [];
    const subtasks: { taskId: string; title: string }[] = [];
    const activities: { taskId: string; actorId: string; action: string; detail: string }[] = [];
    for (const p of planned) {
      const taskId = idByNumber.get(p.number);
      if (!taskId) continue;
      p.row.taskId = taskId;
      p.row.taskKey = `${project.key}-${p.number}`;
      for (const key of p.row.data!.labelKeys) {
        const labelId = labelIdByKey.get(key);
        if (labelId) taskLabels.push({ taskId, labelId });
      }
      for (const title of p.row.data!.subtasks) subtasks.push({ taskId, title });
      activities.push({ taskId, actorId, action: "CREATED", detail: "đã tạo task này (import)" });
    }

    for (const part of chunks(taskLabels)) await tx.taskLabel.createMany({ data: part, skipDuplicates: true });
    for (const part of chunks(subtasks)) await tx.subtask.createMany({ data: part });
    if (activities.length) await tx.activity.createMany({ data: activities });

    createdTasks.push(...inserted);
  }

  return { validation, createdTasks, createdSprintCount, createdLabelCount };
}

function buildResponse(
  validation: ImportValidation,
  meta: { dryRun: boolean; fileName: string; project: { id: string; key: string; name: string } }
): ImportApiResponse {
  const sprints = validation.sprints.map(publicSprintRow);
  const tasks = validation.tasks.map(publicTaskRow);
  return {
    dryRun: meta.dryRun,
    fileName: meta.fileName,
    project: meta.project,
    importedAt: new Date().toISOString(),
    summary: validation.summary,
    newLabels: validation.newLabels.map((l) => l.name),
    sprints,
    tasks,
  };
}

