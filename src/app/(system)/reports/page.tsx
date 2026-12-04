import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { resolveProjectScope } from "@/lib/project-scope";
import { ProjectScope } from "@/components/project/project-scope";
import { ReportsView } from "./reports-view";

export const dynamic = "force-dynamic";

/** Báo Cáo & KPI — dự án chỉ là tham số lọc: /reports?projectId=<id|key> (mặc định dự án dùng gần nhất). */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const { projectId } = await searchParams;
  const scope = await resolveProjectScope(user, projectId);
  if (!scope) redirect("/welcome");

  return (
    <ProjectScope projectId={scope.project.id} projects={scope.projects} permCtx={scope.permCtx}>
      <ReportsView />
    </ProjectScope>
  );
}
