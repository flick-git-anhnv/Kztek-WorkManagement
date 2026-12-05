import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { parseBoardProjectsParam, resolveBoardProjects } from "@/lib/board-access";
import { getProjectPermissionsMap } from "@/lib/permissions-server";

// Các quyền Board cần biết theo từng dự án (gửi kèm projects[].permissions)
const BOARD_PERMISSION_KEYS = [
  "tasks.create",
  "tasks.edit",
  "tasks.move_status",
  "tasks.assign",
  "tasks.delete",
  "sprints.create",
];

const taskInclude = {
  assignee: { select: { id: true, name: true, avatarColor: true } },
  labels: { include: { label: true } },
  subtasks: true,
  attachments: true,
  _count: { select: { comments: true } },
} as const;

/**
 * GET /api/board?projects=all|id1,id2,...
 * Dữ liệu Board Công Việc của NHIỀU dự án cùng lúc. Chỉ trả về dữ liệu của các dự án
 * mà user là thành viên (hoặc ADMIN hệ thống); id không có quyền bị loại bỏ phía server.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);

    const requested = parseBoardProjectsParam(req.nextUrl.searchParams.get("projects"));
    const access = await resolveBoardProjects(user, requested);
    const projectIds = access.map((a) => a.id);
    const roleByProject = new Map(access.map((a) => [a.id, a.role]));

    if (projectIds.length === 0) {
      return NextResponse.json({ projects: [], tasks: [], sprints: [], labels: [], members: [] });
    }

    return NextResponse.json(await loadBoardData(user, projectIds, roleByProject));
  } catch (err: unknown) {
    if (err instanceof Response && err.status === 401) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    console.error("GET /api/board error:", err);
    return NextResponse.json({ error: "Lỗi tải Board công việc" }, { status: 500 });
  }
}

async function loadBoardData(
  user: { id: string; role: string },
  projectIds: string[],
  roleByProject: Map<string, string>
) {
  const [projects, tasks, sprints, labels, members, tickets] = await Promise.all([
    prisma.project.findMany({
      where: { id: { in: projectIds } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.task.findMany({
      where: { projectId: { in: projectIds } },
      include: taskInclude,
      orderBy: { position: "asc" },
    }),
    prisma.sprint.findMany({ where: { projectId: { in: projectIds } }, orderBy: { createdAt: "asc" } }),
    prisma.label.findMany({ where: { projectId: { in: projectIds } }, orderBy: { name: "asc" } }),
    prisma.projectMember.findMany({
      where: { projectId: { in: projectIds } },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarColor: true,
            title: true,
            isActive: true,
            team: { select: { id: true, name: true, code: true, color: true } },
          },
        },
      },
    }),
    // Task liên kết Ticket khách hàng (Danh sách báo trước task không xóa được)
    prisma.customerTicket.findMany({
      where: { convertedTask: { projectId: { in: projectIds } } },
      select: { convertedTaskId: true },
    }),
  ]);

  // Quyền thao tác theo từng dự án (Import, sửa hàng loạt…) — UI chỉ ẩn/hiện, server vẫn kiểm tra lại
  const permissionsByProject = await getProjectPermissionsMap(
    user,
    projects.map((p) => ({ id: p.id, ownerId: p.ownerId, role: roleByProject.get(p.id) ?? null })),
    BOARD_PERMISSION_KEYS
  );

  return {
    projects: projects.map((p) => ({
      ...p,
      currentRole: roleByProject.get(p.id) ?? "MEMBER",
      permissions: permissionsByProject.get(p.id) ?? [],
    })),
    tasks,
    sprints,
    labels,
    members,
    ticketTaskIds: tickets.map((t) => t.convertedTaskId),
  };
}
