import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { MyStatsView } from "./my-stats-view";

export const dynamic = "force-dynamic";

/**
 * Thống Kê Công Việc (đa dự án): /my-stats?projectId=<id|key>
 * ?projectId chỉ là bộ lọc khởi tạo; không có = tất cả dự án được phép (API tự lọc theo quyền).
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const { projectId } = await searchParams;
  const raw = typeof projectId === "string" ? projectId.trim() : "";
  const project = raw
    ? await prisma.project.findFirst({
        where: {
          OR: [{ id: raw }, { key: { equals: raw, mode: "insensitive" } }],
          ...(user.role === "ADMIN" ? {} : { members: { some: { userId: user.id } } }),
        },
        select: { id: true },
      })
    : null;

  return <MyStatsView initialProjectIds={project ? [project.id] : []} />;
}
