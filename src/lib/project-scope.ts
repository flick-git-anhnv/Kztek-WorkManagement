import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getUserPermissionContext } from "@/lib/permissions-server";

export const ACTIVE_PROJECT_COOKIE = "flowboard_active_project";

export type ScopeProject = { id: string; name: string; key: string; status: string };

/**
 * Trang cấp ngoài có bộ lọc dự án (?projectId=<id|key>): /dashboard, /sprints, /reports, /my-stats.
 * Dự án chỉ là tham số lọc — không còn route /projects/[projectId]/...
 * Thứ tự chọn: ?projectId -> cookie dự án dùng gần nhất -> dự án đầu tiên user tham gia -> dự án đầu tiên được xem.
 * Trả null khi user chưa được xem dự án nào.
 */
export async function resolveProjectScope(
  user: { id: string; role: string },
  rawProjectId: string | string[] | undefined
) {
  const rows = await prisma.project.findMany({
    where: user.role === "ADMIN" ? undefined : { members: { some: { userId: user.id } } },
    select: {
      id: true,
      name: true,
      key: true,
      status: true,
      members: { where: { userId: user.id }, select: { id: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  if (rows.length === 0) return null;

  const projects: ScopeProject[] = rows.map(({ id, name, key, status }) => ({ id, name, key, status }));
  const find = (raw: string | undefined) => {
    const v = raw?.trim();
    if (!v) return undefined;
    return projects.find((p) => p.id === v || p.key.toUpperCase() === v.toUpperCase());
  };

  const requested = find(typeof rawProjectId === "string" ? rawProjectId : undefined);
  const cookieStore = await cookies();
  const project =
    requested ||
    find(cookieStore.get(ACTIVE_PROJECT_COOKIE)?.value) ||
    projects.find((p) => rows.find((r) => r.id === p.id)?.members.length) ||
    projects[0];

  const permCtx = await getUserPermissionContext(user.id, project.id, user.role);
  return { projects, project, requested: Boolean(requested), permCtx };
}

export type ProjectScopeData = NonNullable<Awaited<ReturnType<typeof resolveProjectScope>>>;
