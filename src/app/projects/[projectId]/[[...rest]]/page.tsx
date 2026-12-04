import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// Trang lọc theo dự án: dự án truyền qua ?projectId
const PROJECT_FILTER_PAGES = new Set(["dashboard", "sprints", "reports"]);
// Trang không gắn dự án
const GLOBAL_PAGES = new Set(["my-stats", "all-projects", "users", "settings", "notion"]);

/**
 * Route cũ /projects/[projectId]/... đã bỏ — dự án giờ chỉ là tham số lọc trên route cấp ngoài
 * (/dashboard, /sprints, /reports, /board, /tickets...). Giữ lại để link cũ (email, thông báo, bookmark)
 * vẫn mở đúng trang: chuyển hướng và giữ nguyên các query khác (taskId, sprintId, ticketId...).
 */
export default async function LegacyProjectRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string; rest?: string[] }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [{ projectId, rest }, query, user] = await Promise.all([params, searchParams, getSessionUser()]);
  if (!user) redirect("/login");

  const page = rest?.[0] ?? "dashboard";

  // projectId trên URL có thể là id hoặc key dự án -> quy về id (chỉ dự án user có quyền)
  const project = await prisma.project.findFirst({
    where:
      user.role === "ADMIN"
        ? { OR: [{ id: projectId }, { key: projectId }] }
        : { OR: [{ id: projectId }, { key: projectId }], members: { some: { userId: user.id } } },
    select: { id: true },
  });

  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || key === "projects" || key === "projectId") continue;
    for (const v of Array.isArray(value) ? value : [value]) next.append(key, v);
  }

  let target: string;
  if (page === "board") {
    target = "/board";
    if (project) next.set("projects", project.id);
  } else if (page === "tickets") {
    // Module ticket tự kiểm tra quyền và chấp nhận id hoặc key
    target = "/tickets";
    next.set("projectId", project?.id ?? projectId);
  } else if (GLOBAL_PAGES.has(page)) {
    target = `/${page}`;
  } else {
    target = `/${PROJECT_FILTER_PAGES.has(page) ? page : "dashboard"}`;
    if (project) next.set("projectId", project.id);
  }

  const qs = next.toString();
  redirect(qs ? `${target}?${qs}` : target);
}
