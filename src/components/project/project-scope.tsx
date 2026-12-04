"use client";

import { createContext, useContext, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Dropdown } from "primereact/dropdown";
import { FolderKanban } from "lucide-react";
import { PermissionsProvider } from "@/lib/permissions-context";
import { cn } from "@/lib/utils";

type ScopeProject = { id: string; name: string; key: string; status: string };

type ProjectScopeValue = { projectId: string; projects: ScopeProject[] };

const ProjectScopeContext = createContext<ProjectScopeValue | null>(null);

/**
 * Bọc nội dung trang có bộ lọc dự án (?projectId=): quyền theo dự án đang lọc (PermissionsProvider lồng,
 * ghi đè quyền của layout) và ghi nhớ dự án vào cookie để lần sau mở trang không kèm ?projectId vẫn đúng dự án.
 */
export function ProjectScope({
  projectId,
  projects,
  permCtx,
  children,
}: {
  projectId: string;
  projects: ScopeProject[];
  permCtx: {
    permissions: string[];
    role: string;
    projectRole: string | null;
    isAdmin: boolean;
    isOwner: boolean;
    canCreateProject: boolean;
  };
  children: React.ReactNode;
}) {
  useEffect(() => {
    document.cookie = `flowboard_active_project=${projectId}; path=/; max-age=2592000; SameSite=Lax`;
  }, [projectId]);

  return (
    <ProjectScopeContext.Provider value={{ projectId, projects }}>
      <PermissionsProvider
        key={projectId}
        projectId={projectId}
        initialPermissions={permCtx.permissions}
        initialRole={permCtx.role}
        initialProjectRole={permCtx.projectRole}
        initialIsAdmin={permCtx.isAdmin}
        initialIsOwner={permCtx.isOwner}
        initialCanCreateProject={permCtx.canCreateProject}
      >
        {children}
      </PermissionsProvider>
    </ProjectScopeContext.Provider>
  );
}

export function useProjectScope(): ProjectScopeValue {
  const ctx = useContext(ProjectScopeContext);
  if (!ctx) throw new Error("useProjectScope phải dùng bên trong ProjectScope");
  return ctx;
}

/** Ô chọn dự án lọc cho trang hiện tại — đổi ?projectId trên URL, giữ nguyên các tham số khác. */
export function ProjectFilter({ className }: { className?: string }) {
  const { projectId, projects } = useProjectScope();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function select(id: string) {
    if (!id || id === projectId) return;
    const qs = new URLSearchParams(searchParams.toString());
    qs.set("projectId", id);
    router.push(`${pathname}?${qs.toString()}`);
  }

  return (
    <div className={cn("flex items-center gap-1.5 min-w-0", className)}>
      <FolderKanban className="h-4 w-4 text-accent shrink-0" />
      <Dropdown
        value={projectId}
        options={projects.map((p) => ({ label: `${p.name} (${p.key})`, value: p.id }))}
        onChange={(e) => select(e.value)}
        filter={projects.length > 5}
        filterPlaceholder="Tìm tên hoặc mã dự án..."
        aria-label="Lọc theo dự án"
        className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl min-w-0 max-w-[220px] sm:max-w-[320px]"
      />
    </div>
  );
}
