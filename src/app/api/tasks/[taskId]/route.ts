import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { publish } from "@/lib/bus";
import { canDeleteTask } from "@/lib/permissions";
import {
  TASK_INCLUDE,
  TASK_UPDATE_SCHEMA,
  executeTaskPatch,
  requireAuthUser,
  requireProjectTaskAccess,
} from "@/lib/task-activity";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ taskId: string }> }
) {
  const auth = await requireAuthUser(req);
  if (!auth.ok) return auth.response;
  const { user } = auth;
  const { taskId } = await params;

  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: TASK_INCLUDE,
  });

  if (!task) {
    return NextResponse.json({ error: "Không tìm thấy task" }, { status: 404 });
  }

  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId: task.projectId, userId: user.id } },
  });

  if (!member && user.role !== "ADMIN") {
    return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
  }

  return NextResponse.json({ task });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ taskId: string }> }
) {
  const auth = await requireAuthUser(req);
  if (!auth.ok) return auth.response;
  const { user } = auth;
  const { taskId } = await params;

  const existing = await prisma.task.findUnique({
    where: { id: taskId },
    select: { id: true, projectId: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy task" }, { status: 404 });
  }

  const access = await requireProjectTaskAccess(user, existing.projectId, taskId, {
    requireEdit: true,
  });
  if (!access.ok) return access.response;

  const body = await req.json().catch(() => null);
  const parsed = TASK_UPDATE_SCHEMA.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" }, { status: 400 });
  }

  const result = await executeTaskPatch({
    user,
    projectId: existing.projectId,
    taskId,
    data: parsed.data,
  });
  if (!result.ok) return result.response;

  return NextResponse.json({ task: result.task });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ taskId: string }> }
) {
  const auth = await requireAuthUser(req);
  if (!auth.ok) return auth.response;
  const { user } = auth;
  const { taskId } = await params;

  const existing = await prisma.task.findUnique({
    where: { id: taskId },
    select: { id: true, projectId: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy task" }, { status: 404 });
  }

  const access = await requireProjectTaskAccess(user, existing.projectId, taskId);
  if (!access.ok) return access.response;

  const { member, task } = access;
  if (member && !canDeleteTask(member.role) && user.role !== "ADMIN" && task.creatorId !== user.id) {
    return NextResponse.json(
      { error: "Bạn không có quyền xóa task này (chỉ Admin/Owner hoặc Người tạo)" },
      { status: 403 }
    );
  }

  await prisma.task.delete({ where: { id: taskId } });
  publish(existing.projectId, { type: "TASK_DELETED", taskId, actorId: user.id });
  return NextResponse.json({ ok: true });
}
