"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useDeferredValue } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCorners,
  pointerWithin,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
  type CollisionDetection,
  defaultDropAnimationSideEffects,
  type DropAnimation,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import {
  Plus,
  Search,
  Wifi,
  WifiOff,
  Filter,
  Users,
  Shield,
  Eye,
  ArrowUpDown,
  RotateCcw,
  Sparkles,
  X,
  FolderKanban,
  Ban,
  CheckCircle2,
} from "lucide-react";
import { BOARD_COLUMN_STATUSES, TASK_STATUSES, PRIORITIES, TASK_TYPES } from "@/lib/constants";
import { invalidateTaskRelatedCaches } from "@/lib/tab-cache";
import { formatCancelledAtVi } from "@/lib/date-input";
import type { MemberDto, MultiBoardData, TaskDto, TaskProjectTag } from "@/lib/types";
import { canCreateTask, isViewer } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dropdown } from "primereact/dropdown";
import { BoardColumn } from "@/components/board/board-column";
import { TaskCard } from "@/components/board/task-card";
import {
  BoardProjectPicker,
  type BoardProjectOption,
  type BoardProjectSelection,
} from "@/components/board/board-project-picker";
import { useTabCache } from "@/lib/tab-cache";
import { useIsClient, useLocalStorageRaw, writeLocalStorage } from "@/lib/client-store";

// Lazy-loaded Dialogs to reduce initial JS bundle and render latency
const TaskDialog = dynamic(() => import("@/components/board/task-dialog").then((m) => m.TaskDialog), {
  ssr: false,
});
const NewTaskDialog = dynamic(() => import("@/components/board/new-task-dialog").then((m) => m.NewTaskDialog), {
  ssr: false,
});
const NotionDialog = dynamic(() => import("@/components/notion/notion-dialog").then((m) => m.NotionDialog), {
  ssr: false,
});
const MemberDialog = dynamic(() => import("@/components/project/member-dialog").then((m) => m.MemberDialog), {
  ssr: false,
});

const PRIORITY_ORDER: Record<string, number> = {
  URGENT: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

const dropAnimationConfig: DropAnimation = {
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: "0.35",
      },
    },
  }),
  duration: 220,
  easing: "cubic-bezier(0.18, 0.67, 0.6, 1.22)",
};

/**
 * Chuẩn hoá lựa chọn dự án từ chuỗi (query `?projects=` hoặc localStorage):
 * "all" => ALL; "id1,id2" (chấp nhận cả key dự án) => danh sách id hợp lệ.
 * Trả về null nếu rỗng / không còn dự án nào user có quyền.
 */
function parseSelection(raw: string | null, projects: BoardProjectOption[]): BoardProjectSelection | null {
  const value = raw?.trim();
  if (!value) return null;
  if (value.toLowerCase() === "all") return "ALL";
  const tokens = new Set(value.split(",").map((s) => s.trim()).filter(Boolean));
  const ids = projects.filter((p) => tokens.has(p.id) || tokens.has(p.key)).map((p) => p.id);
  return ids.length ? ids : null;
}

function selectionToParam(selection: BoardProjectSelection): string {
  return selection === "ALL" ? "all" : [...selection].sort().join(",");
}

export function BoardView({
  userId,
  projects,
  memberProjectIds,
  defaultProjectId,
}: {
  userId: string;
  projects: BoardProjectOption[];
  memberProjectIds: string[];
  defaultProjectId: string;
}) {
  // Lựa chọn dự án phụ thuộc localStorage (chỉ có ở client) -> chờ tới khi ở client mới
  // fetch/mở SSE, tránh bắn request thừa cho lựa chọn mặc định lúc hydrate.
  const isClient = useIsClient();
  const searchParams = useSearchParams();
  const urlTaskId = searchParams.get("taskId");
  const urlSprintId = searchParams.get("sprintId");
  const urlProjects = searchParams.get("projects");

  // Lựa chọn dự án: ưu tiên URL (chia sẻ / refresh) -> lựa chọn gần nhất (localStorage) -> dự án mặc định
  const selectionStorageKey = `kztek_board_projects_${userId}`;
  const storedSelection = useLocalStorageRaw(selectionStorageKey);
  const selection = useMemo<BoardProjectSelection>(
    () =>
      parseSelection(urlProjects, projects) ??
      parseSelection(storedSelection, projects) ??
      [defaultProjectId],
    [urlProjects, storedSelection, projects, defaultProjectId]
  );
  const projectsParam = selectionToParam(selection);

  const [connected, setConnected] = useState(false);

  // Đổi lựa chọn dự án -> kết nối realtime cũ không còn đúng, reset trạng thái ngay trong render
  const [prevProjectsParam, setPrevProjectsParam] = useState(projectsParam);
  if (projectsParam !== prevProjectsParam) {
    setPrevProjectsParam(projectsParam);
    setConnected(false);
  }

  // URL chưa có ?projects= (lựa chọn lấy từ localStorage / mặc định) -> ghi lên URL để chia sẻ / refresh giữ nguyên
  useEffect(() => {
    if (!isClient || urlProjects) return;
    const url = new URL(window.location.href);
    url.searchParams.set("projects", projectsParam);
    window.history.replaceState(null, "", url.toString());
  }, [isClient, urlProjects, projectsParam]);

  // Filters State
  const [search, setSearch] = useState("");
  const [sprintFilter, setSprintFilter] = useState<string>(urlSprintId || "ALL");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [timeFilter, setTimeFilter] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");

  // Sorting State
  const [sortBy, setSortBy] = useState<string>("MANUAL");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // Dialogs State
  const [activeTask, setActiveTask] = useState<TaskDto | null>(null);
  const [openTaskId, setOpenTaskId] = useState<string | null>(urlTaskId);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newTaskStatus, setNewTaskStatus] = useState("TODO");
  const [newTaskProjectId, setNewTaskProjectId] = useState<string | null>(null);
  // Hộp chọn dự án đích khi tạo task trong chế độ xem nhiều dự án
  const [projectChooserOpen, setProjectChooserOpen] = useState(false);
  const [notionOpen, setNotionOpen] = useState(false);
  const [memberOpen, setMemberOpen] = useState(false);
  const [activeMobileColumn, setActiveMobileColumn] = useState<string>("TODO");
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const boardContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Đổi dự án hiển thị: ghi lên URL (giữ khi refresh / chia sẻ link) và nhớ vào localStorage
  function changeSelection(next: BoardProjectSelection) {
    const param = selectionToParam(next);
    const url = new URL(window.location.href);
    url.searchParams.set("projects", param);
    // Sprint thuộc về dự án cũ -> bỏ khỏi URL để không lọc sai
    url.searchParams.delete("sprintId");
    window.history.replaceState(null, "", url.toString());
    writeLocalStorage(selectionStorageKey, param);
    setSprintFilter("ALL");
    setAssigneeFilter("ALL");
  }

  // Helper sync tab active với vị trí cuộn thực tế của board
  function scrollToMobileColumn(statusId: string) {
    setActiveMobileColumn(statusId);
    const container = boardContainerRef.current;
    const colEl = document.getElementById(`board-col-${statusId}`);
    if (container && colEl) {
      const targetLeft = colEl.offsetLeft - container.offsetLeft - 12;
      container.scrollTo({ left: targetLeft, behavior: "smooth" });
    }
  }

  function handleBoardScroll() {
    const container = boardContainerRef.current;
    if (!container) return;
    const currentScrollLeft = container.scrollLeft;
    let closestId: string = BOARD_COLUMN_STATUSES[0].id;
    let minDiff = Infinity;
    for (const s of BOARD_COLUMN_STATUSES) {
      const colEl = document.getElementById(`board-col-${s.id}`);
      if (colEl) {
        const target = colEl.offsetLeft - container.offsetLeft - 12;
        const diff = Math.abs(target - currentScrollLeft);
        if (diff < minDiff) {
          minDiff = diff;
          closestId = s.id;
        }
      }
    }
    setActiveMobileColumn(closestId);
  }

  // Horizontal wheel scroll handler for board
  useEffect(() => {
    const el = boardContainerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement;
      const verticalScrollable = target.closest(".overflow-y-auto");

      // Nếu đang hover trên cột có thể cuộn dọc và chưa chạm đáy/đỉnh -> cho phép cuộn dọc
      if (verticalScrollable) {
        const canScrollUp = verticalScrollable.scrollTop > 0 && e.deltaY < 0;
        const canScrollDown =
          verticalScrollable.scrollTop + verticalScrollable.clientHeight < verticalScrollable.scrollHeight - 2 &&
          e.deltaY > 0;
        if (canScrollUp || canScrollDown) {
          return;
        }
      }

      // Ngược lại, cuộn ngang cả board
      if (e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY * 0.8;
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, []);

  // Đồng bộ state theo query param của URL. Điều chỉnh ngay trong lúc render
  // (thay vì useEffect) để dialog/filter đúng ngay từ lượt render đầu tiên sau
  // khi URL thay đổi, không render thừa với giá trị cũ.
  const [prevUrlTaskId, setPrevUrlTaskId] = useState(urlTaskId);
  if (urlTaskId !== prevUrlTaskId) {
    setPrevUrlTaskId(urlTaskId);
    if (urlTaskId) setOpenTaskId(urlTaskId);
  }

  const [prevUrlSprintId, setPrevUrlSprintId] = useState(urlSprintId);
  if (urlSprintId !== prevUrlSprintId) {
    setPrevUrlSprintId(urlSprintId);
    if (urlSprintId) setSprintFilter(urlSprintId);
  }

  const boardApiUrl = `/api/board?projects=${encodeURIComponent(projectsParam)}`;
  const [autoFillToast, setAutoFillToast] = useState<string | null>(null);
  const autoFillToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (autoFillToastTimerRef.current) clearTimeout(autoFillToastTimerRef.current);
    };
  }, []);

  const fetchBoard = useCallback(async (): Promise<MultiBoardData> => {
    const headers: Record<string, string> = {};
    try {
      const token = localStorage.getItem("flowboard_session");
      if (token) headers["Authorization"] = `Bearer ${token}`;
    } catch {}

    const res = await fetch(boardApiUrl, {
      credentials: "same-origin",
      headers,
    });
    if (!res.ok) throw new Error("Failed to load board tasks");
    return await res.json();
  }, [boardApiUrl]);

  const {
    data,
    loading,
    mutate: setData,
    revalidate: loadBoard,
  } = useTabCache<MultiBoardData>(isClient ? boardApiUrl : null, fetchBoard, {
    staleTime: 15000,
  });

  // ===== Dữ liệu tra cứu theo dự án =====
  const isMulti = (data?.projects.length ?? 0) > 1;
  const singleProject = !isMulti ? data?.projects[0] ?? null : null;

  const projectById = useMemo(
    () => new Map((data?.projects ?? []).map((p) => [p.id, p])),
    [data?.projects]
  );

  // Nhãn mã dự án trên thẻ task — chỉ khi xem nhiều dự án
  const projectTags = useMemo<Record<string, TaskProjectTag> | undefined>(() => {
    if (!data || data.projects.length <= 1) return undefined;
    return Object.fromEntries(data.projects.map((p) => [p.id, { key: p.key, name: p.name }]));
  }, [data]);

  const membersByProject = useMemo(() => {
    const map: Record<string, MemberDto[]> = {};
    for (const m of data?.members ?? []) (map[m.projectId] ??= []).push(m);
    return map;
  }, [data?.members]);

  // Dự án mà user chỉ có quyền xem (Viewer) -> khoá kéo thả / giao nhanh task của dự án đó
  const readOnlyProjectIds = useMemo(
    () => new Set((data?.projects ?? []).filter((p) => isViewer(p.currentRole)).map((p) => p.id)),
    [data?.projects]
  );

  const creatableProjects = useMemo(
    () => (data?.projects ?? []).filter((p) => canCreateTask(p.currentRole)),
    [data?.projects]
  );

  const isReadOnlyTask = useCallback(
    (task: TaskDto | undefined | null) => !task || readOnlyProjectIds.has(task.projectId),
    [readOnlyProjectIds]
  );

  // Quick-assign straight from the card, without opening the full task dialog
  const quickAssign = useCallback(
    async (taskId: string, userId: string | null) => {
      const task = data?.tasks.find((t) => t.id === taskId);
      if (!task || isReadOnlyTask(task)) return;
      const targetMember =
        (membersByProject[task.projectId] ?? []).find((m) => m.user.id === userId)?.user || null;

      // Optimistic update tức thì trên UI (< 1ms)
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  assigneeId: userId,
                  assignee: targetMember
                    ? { id: targetMember.id, name: targetMember.name, avatarColor: targetMember.avatarColor }
                    : null,
                }
              : t
          ),
        };
      });

      try {
        const res = await fetch(`/api/projects/${task.projectId}/tasks/${taskId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ assigneeId: userId }),
        });
        if (!res.ok) loadBoard();
      } catch (err) {
        console.error("Quick assign failed:", err);
        loadBoard();
      }
    },
    [data?.tasks, membersByProject, isReadOnlyTask, loadBoard, setData]
  );

  // Mở form tạo task: 1 dự án có quyền tạo -> mở luôn; nhiều dự án -> hỏi dự án đích trước
  const openNewTask = useCallback(
    (status: string) => {
      if (creatableProjects.length === 0) return;
      setNewTaskStatus(status);
      if (creatableProjects.length === 1) {
        setNewTaskProjectId(creatableProjects[0].id);
        setNewTaskOpen(true);
      } else {
        setProjectChooserOpen(true);
      }
    },
    [creatableProjects]
  );

  // Keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.key === "c" || e.key === "C") {
        e.preventDefault();
        openNewTask("TODO");
      } else if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if ((e.key === "n" || e.key === "N") && singleProject) {
        // Notion Hub gắn với 1 dự án -> chỉ mở khi Board đang xem đúng 1 dự án
        e.preventDefault();
        setNotionOpen(true);
      } else if (e.altKey && (e.key === "h" || e.key === "H")) {
        e.preventDefault();
        setStatusFilter((prev) => (prev === "CANCELLED" ? "ALL" : "CANCELLED"));
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openNewTask, singleProject]);

  // Realtime SSE — 1 kết nối cho toàn bộ dự án đang chọn
  useEffect(() => {
    if (!isClient) return;
    const es = new EventSource(`/api/board/stream?projects=${encodeURIComponent(projectsParam)}`);
    let errorCount = 0;
    let reloadTimer: ReturnType<typeof setTimeout> | null = null;

    es.onopen = () => {
      errorCount = 0;
      setConnected(true);
    };
    es.onerror = () => {
      setConnected(false);
      errorCount++;
      // Server từ chối (401/403 -> CLOSED) hoặc lỗi lặp lại -> dừng hẳn, không để trình duyệt reconnect mãi
      if (es.readyState === EventSource.CLOSED || errorCount >= 5) es.close();
    };
    es.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === "CONNECTED") {
          setConnected(true);
          return;
        }
        // Sự kiện ticket khách hàng không làm thay đổi Board
        if (typeof msg.type === "string" && msg.type.startsWith("TICKET_")) return;
        // Gom nhiều sự kiện liên tiếp (nhiều dự án cùng lúc) thành 1 lần tải lại
        if (reloadTimer) clearTimeout(reloadTimer);
        reloadTimer = setTimeout(() => {
          reloadTimer = null;
          loadBoard();
        }, 400);
      } catch {
        // ignore
      }
    };

    return () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      es.close();
    };
  }, [isClient, projectsParam, loadBoard]);

  // Không dùng MouseSensor: PointerSensor luôn nhận pointerdown trước nên MouseSensor không bao giờ kích hoạt
  const touchSensor = useSensor(TouchSensor, {
    activationConstraint: { delay: 150, tolerance: 6 },
  });
  const pointerSensor = useSensor(PointerSensor, {
    activationConstraint: { distance: 4 },
  });
  const keyboardSensor = useSensor(KeyboardSensor);
  const sensors = useSensors(touchSensor, pointerSensor, keyboardSensor);

  const collisionDetectionStrategy: CollisionDetection = useCallback((args) => {
    const pointerCollisions = pointerWithin(args);
    if (pointerCollisions.length > 0) {
      return pointerCollisions;
    }
    return closestCorners(args);
  }, []);

  const deferredSearch = useDeferredValue(search);

  // Filter & Sort Calculation
  const { tasksByStatus, cancelledTasks, totalCancelledCount } = useMemo(() => {
    const map: Record<string, TaskDto[]> = {};
    for (const s of BOARD_COLUMN_STATUSES) map[s.id] = [];
    const cancelled: TaskDto[] = [];
    if (!data) return { tasksByStatus: map, cancelledTasks: cancelled, totalCancelledCount: 0 };

    const totalCancelled = data.tasks.filter((t) => t.status === "CANCELLED").length;
    const q = deferredSearch.trim().toLowerCase();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(startOfToday.getTime() + 86400000 - 1);
    const endOfWeek = new Date(startOfToday.getTime() + 7 * 86400000);

    const filtered = data.tasks.filter((t) => {
      if (q) {
        const projectKey = projectById.get(t.projectId)?.key ?? "";
        const matchKey = `${projectKey}-${t.number}`.toLowerCase().includes(q);
        const matchTitle = t.title.toLowerCase().includes(q);
        const matchDesc = t.description?.toLowerCase().includes(q);
        const matchReason = t.cancelReason?.toLowerCase().includes(q);
        if (!matchKey && !matchTitle && !matchDesc && !matchReason) return false;
      }

      if (sprintFilter !== "ALL") {
        if (sprintFilter === "NONE" && t.sprintId) return false;
        if (sprintFilter !== "NONE" && t.sprintId !== sprintFilter) return false;
      }

      if (statusFilter === "ALL") {
        if (t.status === "CANCELLED") return false;
      } else if (t.status !== statusFilter) {
        return false;
      }

      if (assigneeFilter !== "ALL") {
        if (assigneeFilter === "UNASSIGNED" && t.assigneeId) return false;
        if (assigneeFilter !== "UNASSIGNED" && t.assigneeId !== assigneeFilter) return false;
      }

      if (priorityFilter !== "ALL" && t.priority !== priorityFilter) return false;
      if (typeFilter !== "ALL" && t.type !== typeFilter) return false;

      if (timeFilter !== "ALL") {
        if (timeFilter === "NO_DUE_DATE" && t.dueDate) return false;
        if (timeFilter === "TODAY") {
          if (!t.dueDate) return false;
          const d = new Date(t.dueDate);
          if (d < startOfToday || d > endOfToday) return false;
        }
        if (timeFilter === "THIS_WEEK") {
          if (!t.dueDate) return false;
          const d = new Date(t.dueDate);
          if (d < startOfToday || d > endOfWeek) return false;
        }
        if (timeFilter === "OVERDUE") {
          if (!t.dueDate || t.status === "DONE" || t.status === "CANCELLED") return false;
          const d = new Date(t.dueDate);
          if (d >= startOfToday) return false;
        }
      }

      return true;
    });

    for (const t of filtered) {
      if (t.status === "CANCELLED") {
        cancelled.push(t);
      } else {
        (map[t.status] ??= []).push(t);
      }
    }

    for (const s of BOARD_COLUMN_STATUSES) {
      map[s.id]?.sort((a, b) => {
        let cmp = 0;
        if (sortBy === "PRIORITY") {
          cmp = (PRIORITY_ORDER[b.priority] ?? 0) - (PRIORITY_ORDER[a.priority] ?? 0);
        } else if (sortBy === "DUE_DATE") {
          if (!a.dueDate) return 1;
          if (!b.dueDate) return -1;
          cmp = new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
        } else if (sortBy === "CREATED_AT") {
          cmp = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        } else if (sortBy === "STORY_POINTS") {
          cmp = (b.storyPoints ?? 0) - (a.storyPoints ?? 0);
        } else if (sortBy === "TITLE") {
          cmp = a.title.localeCompare(b.title);
        } else {
          cmp = a.position - b.position;
        }
        return sortOrder === "asc" ? -cmp : cmp;
      });
    }

    cancelled.sort((a, b) => {
      const ta = new Date(a.cancelledAt || a.updatedAt).getTime();
      const tb = new Date(b.cancelledAt || b.updatedAt).getTime();
      return tb - ta;
    });

    return { tasksByStatus: map, cancelledTasks: cancelled, totalCancelledCount: totalCancelled };
  }, [data, projectById, deferredSearch, sprintFilter, statusFilter, assigneeFilter, priorityFilter, timeFilter, typeFilter, sortBy, sortOrder]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (search.trim()) count++;
    if (sprintFilter !== "ALL") count++;
    if (statusFilter !== "ALL") count++;
    if (assigneeFilter !== "ALL") count++;
    if (priorityFilter !== "ALL") count++;
    if (timeFilter !== "ALL") count++;
    if (typeFilter !== "ALL") count++;
    if (sortBy !== "MANUAL") count++;
    return count;
  }, [search, sprintFilter, statusFilter, assigneeFilter, priorityFilter, timeFilter, typeFilter, sortBy]);

  function resetFilters() {
    setSearch("");
    setSprintFilter("ALL");
    setStatusFilter("ALL");
    setAssigneeFilter("ALL");
    setPriorityFilter("ALL");
    setTimeFilter("ALL");
    setTypeFilter("ALL");
    setSortBy("MANUAL");
    setSortOrder("desc");
  }

  // Options bộ lọc dùng chung cho toolbar desktop & bottom sheet mobile
  const sprintOptions = useMemo(
    () => [
      { label: "Tất cả Sprint", value: "ALL" },
      { label: "Chưa gán Sprint (Backlog)", value: "NONE" },
      ...(data?.sprints ?? []).map((s) => {
        const statusText = s.status === "ACTIVE" ? "Đang chạy" : s.status === "COMPLETED" ? "Đã xong" : "Kế hoạch";
        // Nhiều dự án -> thêm mã dự án vào tên sprint để phân biệt
        const prefix = isMulti ? `${projectById.get(s.projectId)?.key ?? ""} · ` : "";
        return { label: `${prefix}${s.name} (${statusText})`, value: s.id };
      }),
    ],
    [data?.sprints, isMulti, projectById]
  );

  // Gộp nhân sự của các dự án đang xem (1 người có thể ở nhiều dự án -> khử trùng lặp)
  const assigneeOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const m of data?.members ?? []) if (!seen.has(m.user.id)) seen.set(m.user.id, m.user.name);
    return [
      { label: "Tất cả nhân sự", value: "ALL" },
      { label: "Chưa giao", value: "UNASSIGNED" },
      ...Array.from(seen, ([id, name]) => ({ label: name, value: id })).sort((a, b) =>
        a.label.localeCompare(b.label)
      ),
    ];
  }, [data?.members]);

  const activeSprint = useMemo(
    () =>
      singleProject
        ? data?.sprints.find((s) => s.projectId === singleProject.id && s.status === "ACTIVE") ?? null
        : null,
    [data?.sprints, singleProject]
  );

  function handleDragStart(event: DragStartEvent) {
    const task = data?.tasks.find((t) => t.id === event.active.id);
    if (isReadOnlyTask(task)) return;
    setActiveTask(task ?? null);
  }

  function handleDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over || !data) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    const activeTaskItem = data.tasks.find((t) => t.id === activeId);
    const overTaskItem = data.tasks.find((t) => t.id === overId);
    if (!activeTaskItem || isReadOnlyTask(activeTaskItem)) return;

    const targetStatus = overTaskItem
      ? overTaskItem.status
      : BOARD_COLUMN_STATUSES.some((s) => s.id === overId)
      ? overId
      : null;

    if (!targetStatus) return;

    if (activeTaskItem.status !== targetStatus) {
      setData((prev) => {
        if (!prev) return prev;
        const activeIndex = prev.tasks.findIndex((t) => t.id === activeId);
        const overIndex = overTaskItem
          ? prev.tasks.findIndex((t) => t.id === overId)
          : prev.tasks.length;

        const newTasks = [...prev.tasks];
        newTasks[activeIndex] = { ...newTasks[activeIndex], status: targetStatus };

        return {
          ...prev,
          tasks: arrayMove(newTasks, activeIndex, overIndex < 0 ? activeIndex : overIndex),
        };
      });
    }
  }

  async function handleDragEnd(event: DragEndEvent) {
    setActiveTask(null);
    const { active, over } = event;
    if (!over || !data) return;

    const taskId = String(active.id);
    const overId = String(over.id);
    const task = data.tasks.find((t) => t.id === taskId);
    if (!task || isReadOnlyTask(task)) return;

    const overTask = data.tasks.find((t) => t.id === overId);
    const newStatus = overTask
      ? overTask.status
      : BOARD_COLUMN_STATUSES.some((s) => s.id === overId)
      ? overId
      : null;
    if (!newStatus) return;

    // position chỉ có ý nghĩa trong cùng 1 dự án -> chỉ tính theo task cùng dự án trong cột đích.
    // Thả lên thẻ của dự án khác => coi như thả cuối cột (của dự án mình).
    const sameProjectOverTask = overTask && overTask.projectId === task.projectId ? overTask : null;
    const columnTasks = data.tasks
      .filter((t) => t.projectId === task.projectId && t.status === newStatus && t.id !== taskId)
      .sort((a, b) => a.position - b.position);

    let newPosition = task.position;
    if (sameProjectOverTask && sameProjectOverTask.id !== task.id) {
      const overIndex = columnTasks.findIndex((t) => t.id === sameProjectOverTask.id);
      if (overIndex >= 0) {
        const prevTask = columnTasks[overIndex - 1];
        const prevPos = prevTask ? prevTask.position : sameProjectOverTask.position - 1000;
        newPosition = (prevPos + sameProjectOverTask.position) / 2;
      } else {
        newPosition = sameProjectOverTask.position + 500;
      }
    } else if (!sameProjectOverTask) {
      const lastTask = columnTasks[columnTasks.length - 1];
      newPosition = lastTask ? lastTask.position + 1000 : 1000;
    }

    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId ? { ...t, status: newStatus, position: newPosition } : t
        ),
      };
    });

    try {
      const res = await fetch(`/api/projects/${task.projectId}/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ status: newStatus, position: newPosition }),
      });
      if (!res.ok) {
        loadBoard();
      } else {
        const json = await res.json().catch(() => null);
        const serverTask = json?.task as TaskDto | undefined;
        if (serverTask) {
          setData((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              tasks: prev.tasks.map((t) => (t.id === taskId ? serverTask : t)),
            };
          });
          if (!task.startedAt && serverTask.startedAt && newStatus === "IN_PROGRESS") {
            setAutoFillToast(`Đã tự động ghi nhận Ngày bắt đầu thực hiện cho #${task.number}`);
            if (autoFillToastTimerRef.current) clearTimeout(autoFillToastTimerRef.current);
            autoFillToastTimerRef.current = setTimeout(() => setAutoFillToast(null), 3000);
          }
        }
        invalidateTaskRelatedCaches(task.projectId, { keepKey: boardApiUrl });
      }
    } catch (err) {
      console.error("Lỗi cập nhật task:", err);
      loadBoard();
    }
  }

  const projectPicker = (
    <BoardProjectPicker
      projects={projects}
      memberProjectIds={memberProjectIds}
      selection={selection}
      onChange={changeSelection}
    />
  );

  if (loading || !isClient) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden bg-background">
        {/* Skeleton Header — giữ bộ chọn dự án để có thể đổi lựa chọn ngay khi đang tải */}
        <div className="flex h-11 sm:h-14 shrink-0 items-center justify-between border-b border-line px-2.5 sm:px-5 gap-2 bg-surface/40">
          <div className="flex items-center gap-2 min-w-0">
            {projectPicker}
            <div className="h-4 w-24 rounded bg-surface-2 animate-pulse" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-7 w-20 rounded-lg bg-surface-2 animate-pulse" />
            <div className="h-7 w-24 rounded-lg bg-surface-2 animate-pulse" />
          </div>
        </div>

        {/* Skeleton Filter Bar */}
        <div className="flex items-center border-b border-line bg-surface/50 px-2.5 sm:px-5 py-2 gap-2 overflow-x-auto no-scrollbar">
          <div className="h-8 w-48 rounded-lg bg-surface-2 animate-pulse shrink-0" />
          <div className="h-8 w-32 rounded-lg bg-surface-2 animate-pulse shrink-0" />
          <div className="h-8 w-28 rounded-lg bg-surface-2 animate-pulse shrink-0" />
          <div className="h-8 w-28 rounded-lg bg-surface-2 animate-pulse shrink-0" />
        </div>

        {/* Skeleton Columns */}
        <div className="flex flex-1 gap-4 p-4 overflow-hidden">
          {[1, 2, 3, 4].map((col) => (
            <div key={col} className="w-80 shrink-0 rounded-2xl border border-line bg-surface/40 p-2.5 space-y-3">
              <div className="flex items-center justify-between px-2 py-1">
                <div className="h-4 w-24 rounded bg-surface-2 animate-pulse" />
                <div className="h-4 w-6 rounded-full bg-surface-2 animate-pulse" />
              </div>
              <div className="space-y-2.5">
                {[1, 2, 3].map((card) => (
                  <div key={card} className="rounded-xl border border-line bg-surface/80 p-3.5 space-y-2.5">
                    <div className="flex justify-between">
                      <div className="h-3 w-16 rounded bg-surface-2 animate-pulse" />
                      <div className="h-3 w-8 rounded bg-surface-2 animate-pulse" />
                    </div>
                    <div className="h-4 w-full rounded bg-surface-2 animate-pulse" />
                    <div className="h-3 w-3/4 rounded bg-surface-2 animate-pulse" />
                    <div className="flex justify-between pt-2 border-t border-line/40">
                      <div className="h-3 w-12 rounded bg-surface-2 animate-pulse" />
                      <div className="h-5 w-5 rounded-full bg-surface-2 animate-pulse" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!data || data.projects.length === 0) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden bg-background">
        <div className="flex h-10 sm:h-12 shrink-0 items-center border-b border-line px-2.5 sm:px-4 bg-surface/40">
          {projectPicker}
        </div>
        <div className="flex flex-1 items-center justify-center">
          <div className="text-xs text-muted">
            {data ? "Không có dự án nào để hiển thị. Hãy chọn dự án khác." : "Không thể tải thông tin dự án."}
          </div>
        </div>
      </div>
    );
  }

  const readOnlyProjects = data.projects.filter((p) => readOnlyProjectIds.has(p.id));
  const newTaskProject = newTaskProjectId ? projectById.get(newTaskProjectId) ?? null : null;
  const openTask = openTaskId ? data.tasks.find((t) => t.id === openTaskId) ?? null : null;
  const openTaskProject = openTask ? projectById.get(openTask.projectId) ?? null : null;

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-background">
      {/* Viewer Notice Banner */}
      {readOnlyProjects.length > 0 && (
        <div className="flex items-center justify-center gap-2 bg-amber-500/15 border-b border-amber-500/30 py-1.5 px-4 text-xs text-amber-700">
          <Eye className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          {singleProject ? (
            <span>Bạn đang xem dự án ở chế độ <strong>Người xem (Viewer)</strong> — không thể tạo, chỉnh sửa hoặc kéo thả công việc.</span>
          ) : (
            <span className="truncate">
              Chế độ <strong>Người xem (Viewer)</strong> ở dự án{" "}
              <strong>{readOnlyProjects.map((p) => p.key).join(", ")}</strong> — không thể chỉnh sửa hoặc kéo thả task của các dự án này.
            </span>
          )}
        </div>
      )}

      {/* Top Header Bar */}
      <div className="flex h-10 sm:h-12 shrink-0 items-center justify-between border-b border-line px-2.5 sm:px-4 gap-2 sm:gap-2.5 bg-surface/40 backdrop-blur-md">
        {/* Project Picker & Live Status */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          {projectPicker}

          {activeSprint && (
            <span
              className="hidden sm:flex rounded-full bg-accent/15 border border-accent/30 px-2.5 py-0.5 text-[10px] sm:text-[11px] font-bold text-accent items-center gap-1.5 shrink-0 max-w-[200px] md:max-w-[320px] lg:max-w-[420px]"
              title={`Sprint đang chạy: ${activeSprint.name}`}
            >
              <Sparkles className="h-3 w-3 shrink-0 text-accent" />
              <span className="truncate">{activeSprint.name}</span>
            </span>
          )}

          {singleProject?.currentRole && (
            <span className="hidden md:flex rounded-md bg-surface-2 border border-line px-2 py-0.5 text-[10px] font-bold text-muted font-mono items-center gap-1 shrink-0">
              <Shield className="h-3 w-3 text-accent" />
              {singleProject.currentRole}
            </span>
          )}

          <div
            className={`hidden sm:flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${
              connected
                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                : "bg-neutral-800 text-muted"
            }`}
          >
            {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            <span>{connected ? "Realtime Live" : "Mất kết nối"}</span>
          </div>
        </div>

        {/* Primary Action Buttons */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Thành viên & Notion Hub gắn với 1 dự án -> chỉ hiện khi đang xem đúng 1 dự án */}
          {singleProject && (
            <>
              {/* Members Button */}
              <Button
                size="sm"
                variant="outline"
                onClick={() => setMemberOpen(true)}
                className="h-8.5 sm:h-9 px-2.5 sm:px-3 text-xs font-semibold border-line bg-surface hover:bg-surface-2 shadow-sm rounded-xl flex items-center gap-1.5"
                title="Quản lý thành viên"
              >
                <Users className="h-3.5 w-3.5 text-accent" />
                <span className="hidden sm:inline">Thành viên ({data.members.length})</span>
                <span className="sm:hidden">{data.members.length}</span>
              </Button>

              {/* Notion Hub Button */}
              <Button
                size="sm"
                variant="outline"
                onClick={() => setNotionOpen(true)}
                className="h-8.5 sm:h-9 px-2.5 sm:px-3 text-xs font-semibold border-neutral-700 bg-neutral-900 hover:bg-neutral-800 shadow-sm rounded-xl flex items-center gap-1.5 text-white"
                title="Notion Hub"
              >
                <span className="flex h-3.5 w-3.5 sm:h-4 sm:w-4 items-center justify-center rounded bg-neutral-800 text-[9px] sm:text-[10px] font-bold text-white border border-neutral-700">
                  N
                </span>
                <span className="hidden sm:inline">Notion Hub</span>
              </Button>
            </>
          )}

          {/* New Task Button */}
          {creatableProjects.length > 0 ? (
            <Button
              size="sm"
              onClick={() => openNewTask("TODO")}
              className="h-8.5 sm:h-9 px-3 sm:px-3.5 text-xs font-bold bg-accent hover:bg-accent/90 text-white shadow-md shadow-accent/25 rounded-xl"
            >
              <Plus className="h-3.5 w-3.5 sm:mr-1" />
              <span className="hidden sm:inline">Task mới</span>
              <span className="sm:hidden">Tạo</span>
            </Button>
          ) : (
            <span className="rounded-lg bg-surface-2 px-2 py-1 text-xs text-muted font-medium flex items-center gap-1 border border-line">
              <Eye className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Chỉ xem</span>
            </span>
          )}
        </div>
      </div>

      {/* Filter & Sorting Control Toolbar — Desktop (>= sm) */}
      <div className="hidden sm:flex items-center justify-between border-b border-line bg-surface/50 px-3.5 sm:px-4 py-1.5 text-xs gap-2.5 overflow-x-auto no-scrollbar shrink-0">
        <div className="flex items-center gap-2 flex-nowrap shrink-0">
          {/* Search Box */}
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted pointer-events-none z-10" />
            <Input
              ref={searchInputRef}
              placeholder="Tìm task... (bấm /)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8.5 sm:h-9 w-36 sm:w-56 pl-8 text-xs bg-surface border-line focus:border-accent rounded-xl"
            />
          </div>

          {/* Sprint Filter */}
          <Dropdown
            value={sprintFilter}
            options={sprintOptions}
            onChange={(e) => setSprintFilter(e.value)}
            filter={isMulti}
            className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl"
          />

          {/* Assignee Filter */}
          <Dropdown
            value={assigneeFilter}
            options={assigneeOptions}
            onChange={(e) => setAssigneeFilter(e.value)}
            filter={isMulti}
            className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl"
          />

          {/* Status Filter */}
          <Dropdown
            value={statusFilter}
            options={[
              { label: "Trạng thái", value: "ALL" },
              ...TASK_STATUSES.map((s) => ({ label: s.label, value: s.id })),
            ]}
            onChange={(e) => setStatusFilter(e.value)}
            className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl"
          />

          {/* Priority Filter */}
          <Dropdown
            value={priorityFilter}
            options={[
              { label: "Ưu tiên", value: "ALL" },
              ...PRIORITIES.map((p) => ({ label: p.label, value: p.id })),
            ]}
            onChange={(e) => setPriorityFilter(e.value)}
            className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl"
          />

          {/* Time Filter */}
          <Dropdown
            value={timeFilter}
            options={[
              { label: "Thời hạn", value: "ALL" },
              { label: "Hôm nay", value: "TODAY" },
              { label: "Tuần này", value: "THIS_WEEK" },
              { label: "Quá hạn", value: "OVERDUE" },
              { label: "Không hạn", value: "NO_DUE_DATE" },
            ]}
            onChange={(e) => setTimeFilter(e.value)}
            className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl"
          />

          {/* Type Filter */}
          <Dropdown
            value={typeFilter}
            options={[
              { label: "Loại task", value: "ALL" },
              ...TASK_TYPES.map((t) => ({ label: t.label, value: t.id })),
            ]}
            onChange={(e) => setTypeFilter(e.value)}
            className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl"
          />
        </div>

        {/* Sorting & Clear Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === "CANCELLED" ? "ALL" : "CANCELLED"))}
            title="Xem / Ẩn công việc đã hủy (Alt+H)"
            className={cn(
              "hidden sm:inline-flex h-8.5 sm:h-9 px-2.5 rounded-xl border text-xs font-semibold items-center gap-1.5 shrink-0 transition-all cursor-pointer",
              statusFilter === "CANCELLED"
                ? "bg-slate-600 text-white border-slate-600 shadow-sm"
                : "bg-surface border-line text-muted hover:text-foreground hover:border-line-strong"
            )}
          >
            <Ban className="h-3.5 w-3.5 shrink-0" />
            <span>Đã hủy</span>
            <span
              className={cn(
                "px-1.5 py-0.2 rounded-full text-[10px] font-mono",
                statusFilter === "CANCELLED" ? "bg-white/20 text-white" : "bg-surface-2 text-muted"
              )}
            >
              {totalCancelledCount}
            </span>
          </button>
          <div className="flex items-center gap-1 rounded-lg border border-line bg-surface p-0.5">
            <Dropdown
              value={sortBy}
              options={[
                { label: "Kéo thả", value: "MANUAL" },
                { label: "Ưu tiên", value: "PRIORITY" },
                { label: "Hạn chót", value: "DUE_DATE" },
                { label: "Mới nhất", value: "CREATED_AT" },
                { label: "Points", value: "STORY_POINTS" },
                { label: "Tên A-Z", value: "TITLE" },
              ]}
              onChange={(e) => setSortBy(e.value)}
              className="p-inputtext-sm h-6 sm:h-6.5 text-[11px] sm:text-xs bg-surface border-none rounded"
            />

            {sortBy !== "MANUAL" && (
              <button
                onClick={() => setSortOrder((o) => (o === "asc" ? "desc" : "asc"))}
                className="h-6 sm:h-6.5 px-1 sm:px-1.5 rounded hover:bg-surface-2 text-muted hover:text-foreground cursor-pointer flex items-center text-[11px]"
                title={sortOrder === "asc" ? "Tăng dần" : "Giảm dần"}
              >
                <ArrowUpDown className="h-3 w-3" />
              </button>
            )}
          </div>

          {activeFilterCount > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={resetFilters}
              className="h-8.5 sm:h-9 px-2 sm:px-2.5 text-xs text-amber-600 hover:text-amber-700 hover:bg-amber-500/15 flex items-center gap-1.5 font-semibold rounded-xl"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden sm:inline">Xóa lọc ({activeFilterCount})</span>
              <span className="sm:hidden">({activeFilterCount})</span>
            </Button>
          )}
        </div>
      </div>

      {/* Filter & Sorting Control Toolbar — Mobile compact trigger (< sm) */}
      <div className="flex sm:hidden items-center gap-2 border-b border-line bg-surface/50 px-2.5 py-1.5 shrink-0">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted pointer-events-none z-10" />
          <Input
            placeholder="Tìm task..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 w-full pl-8 text-[11px] bg-surface border-line focus:border-accent"
          />
        </div>
        <button
          type="button"
          onClick={() => setMobileFilterOpen(true)}
          className="relative h-8 w-8 shrink-0 flex items-center justify-center rounded-lg border border-line bg-surface hover:bg-surface-2 text-muted hover:text-foreground cursor-pointer transition-colors"
          title="Bộ lọc & sắp xếp"
        >
          <Filter className="h-4 w-4" />
          {activeFilterCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-accent text-[9px] font-bold text-white flex items-center justify-center ring-2 ring-background">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* Mobile Filter & Sort Bottom Sheet (< sm) */}
      {mobileFilterOpen && (
        <div className="sm:hidden fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileFilterOpen(false)}
          />
          <div className="relative bg-surface border-t border-line rounded-t-2xl p-4 max-h-[85vh] overflow-y-auto space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                <Filter className="h-4 w-4 text-accent" />
                Bộ lọc &amp; Sắp xếp
              </h3>
              <button
                onClick={() => setMobileFilterOpen(false)}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-muted hover:bg-surface-2 hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Dropdown
                value={sprintFilter}
                options={sprintOptions}
                onChange={(e) => setSprintFilter(e.value)}
                className="col-span-2 h-10 text-xs bg-surface border border-line rounded-lg"
              />

              <Dropdown
                value={assigneeFilter}
                options={assigneeOptions}
                onChange={(e) => setAssigneeFilter(e.value)}
                className="h-10 text-xs bg-surface border border-line rounded-lg"
              />

              <Dropdown
                value={statusFilter}
                options={[
                  { label: "Trạng thái", value: "ALL" },
                  ...TASK_STATUSES.map((s) => ({ label: s.label, value: s.id })),
                ]}
                onChange={(e) => setStatusFilter(e.value)}
                className="h-10 text-xs bg-surface border border-line rounded-lg"
              />

              <button
                type="button"
                onClick={() => setStatusFilter((prev) => (prev === "CANCELLED" ? "ALL" : "CANCELLED"))}
                className={cn(
                  "h-10 px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-between gap-2 transition-all cursor-pointer",
                  statusFilter === "CANCELLED"
                    ? "bg-slate-600 text-white border-slate-600"
                    : "bg-surface border-line text-foreground"
                )}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Ban className="h-3.5 w-3.5 shrink-0" />
                  <span>Xem công việc đã hủy (Alt+H)</span>
                </span>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-black/10">
                  {totalCancelledCount}
                </span>
              </button>

              <Dropdown
                value={priorityFilter}
                options={[
                  { label: "Ưu tiên", value: "ALL" },
                  ...PRIORITIES.map((p) => ({ label: p.label, value: p.id })),
                ]}
                onChange={(e) => setPriorityFilter(e.value)}
                className="h-10 text-xs bg-surface border border-line rounded-lg"
              />

              <Dropdown
                value={timeFilter}
                options={[
                  { label: "Thời hạn", value: "ALL" },
                  { label: "Hôm nay", value: "TODAY" },
                  { label: "Tuần này", value: "THIS_WEEK" },
                  { label: "Quá hạn", value: "OVERDUE" },
                  { label: "Không hạn", value: "NO_DUE_DATE" },
                ]}
                onChange={(e) => setTimeFilter(e.value)}
                className="h-10 text-xs bg-surface border border-line rounded-lg"
              />

              <Dropdown
                value={typeFilter}
                options={[
                  { label: "Loại task", value: "ALL" },
                  ...TASK_TYPES.map((t) => ({ label: t.label, value: t.id })),
                ]}
                onChange={(e) => setTypeFilter(e.value)}
                className="h-10 text-xs bg-surface border border-line rounded-lg"
              />
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-muted">Sắp xếp theo</span>
              <div className="flex items-center gap-2">
                <Dropdown
                  value={sortBy}
                  options={[
                    { label: "Kéo thả", value: "MANUAL" },
                    { label: "Ưu tiên", value: "PRIORITY" },
                    { label: "Hạn chót", value: "DUE_DATE" },
                    { label: "Mới nhất", value: "CREATED_AT" },
                    { label: "Points", value: "STORY_POINTS" },
                    { label: "Tên A-Z", value: "TITLE" },
                  ]}
                  onChange={(e) => setSortBy(e.value)}
                  className="h-10 flex-1 text-xs bg-surface border border-line rounded-lg"
                />

                {sortBy !== "MANUAL" && (
                  <button
                    onClick={() => setSortOrder((o) => (o === "asc" ? "desc" : "asc"))}
                    className="h-10 w-10 shrink-0 rounded-lg border border-line bg-surface hover:bg-surface-2 text-muted hover:text-foreground cursor-pointer flex items-center justify-center"
                    title={sortOrder === "asc" ? "Tăng dần" : "Giảm dần"}
                  >
                    <ArrowUpDown className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              {activeFilterCount > 0 && (
                <Button
                  variant="outline"
                  onClick={resetFilters}
                  className="flex-1 h-10 text-xs font-semibold text-amber-600 border-amber-500/30 hover:bg-amber-500/15 flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Xóa lọc ({activeFilterCount})
                </Button>
              )}
              <Button
                onClick={() => setMobileFilterOpen(false)}
                className="flex-1 h-10 text-xs font-bold bg-accent hover:bg-accent/90 text-white"
              >
                Áp dụng
              </Button>
            </div>
          </div>
        </div>
      )}

      {statusFilter === "CANCELLED" ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 md:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-8 w-8 rounded-xl bg-slate-500/15 border border-slate-500/30 flex items-center justify-center text-slate-600">
                <Ban className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-foreground">
                  Danh sách công việc đã hủy ({cancelledTasks.length})
                </h2>
                <p className="text-[11px] text-muted">
                  Các công việc này đã bị hủy và không tính vào KPI, tiến độ hoặc quá hạn.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setStatusFilter("ALL")}
              className="h-8 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Quay lại Board 5 cột</span>
            </Button>
          </div>

          {cancelledTasks.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface/60 py-14 px-4 text-center space-y-3">
              <div className="h-12 w-12 rounded-2xl bg-slate-500/10 border border-slate-500/20 flex items-center justify-center text-slate-500">
                <Ban className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-foreground">Không có công việc đã hủy nào</p>
                <p className="text-xs text-muted">
                  Thử thay đổi bộ lọc tìm kiếm hoặc quay lại bảng Kanban 5 cột làm việc.
                </p>
              </div>
              <Button
                type="button"
                onClick={() => setStatusFilter("ALL")}
                className="h-8.5 px-4 text-xs font-bold bg-accent hover:bg-accent/90 text-white cursor-pointer"
              >
                Quay lại Board 5 cột
              </Button>
            </div>
          ) : (
            <>
              {/* Desktop Auto Size * Table (Rule R14) */}
              <div className="hidden md:block rounded-2xl border border-line bg-surface overflow-hidden shadow-xs">
                <table className="w-full table-fixed border-collapse text-xs">
                  <thead className="bg-surface-2/70 border-b border-line text-[11px] font-bold uppercase tracking-wider text-muted">
                    <tr>
                      <th className="w-[96px] px-3 py-2.5 text-left align-middle">Mã việc</th>
                      <th className="w-[24%] px-3 py-2.5 text-left align-middle">Tiêu đề công việc</th>
                      <th className="w-[32%] px-3 py-2.5 text-left align-middle">Lý do hủy</th>
                      <th className="w-[16%] px-3 py-2.5 text-left align-middle">Người phụ trách</th>
                      <th className="w-[125px] px-3 py-2.5 text-left align-middle">Ngày hủy</th>
                      <th className="w-[110px] px-3 py-2.5 text-right align-middle">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {cancelledTasks.map((t) => {
                      const proj = projectById.get(t.projectId);
                      return (
                        <tr
                          key={t.id}
                          onClick={() => setOpenTaskId(t.id)}
                          className="hover:bg-surface-2/50 transition-colors cursor-pointer"
                        >
                          <td className="px-3 py-2.5 align-middle font-mono font-bold text-muted">
                            {proj ? `${proj.key}-${t.number}` : `#${t.number}`}
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <div className="font-semibold text-foreground truncate" title={t.title}>
                              {t.title}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <div className="text-muted line-clamp-2" title={t.cancelReason ?? ""}>
                              {t.cancelReason || "—"}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            {t.assignee ? (
                              <span className="inline-flex items-center gap-1.5 text-foreground font-medium truncate">
                                <span
                                  className="h-5 w-5 rounded-full text-[9px] font-bold text-white inline-flex items-center justify-center shrink-0"
                                  style={{ backgroundColor: t.assignee.avatarColor }}
                                >
                                  {t.assignee.name.slice(0, 2).toUpperCase()}
                                </span>
                                <span className="truncate">{t.assignee.name}</span>
                              </span>
                            ) : (
                              <span className="text-muted">Chưa giao</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 align-middle text-muted font-mono text-[11px]">
                            {t.cancelledAt ? formatCancelledAtVi(t.cancelledAt) : "—"}
                          </td>
                          <td className="px-3 py-2.5 align-middle text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenTaskId(t.id);
                              }}
                              className="h-7 px-2.5 rounded-lg border border-line bg-surface hover:bg-surface-2 text-[11px] font-semibold text-foreground inline-flex items-center cursor-pointer"
                            >
                              Mở chi tiết
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card Stack (< md) */}
              <div className="md:hidden space-y-2.5">
                {cancelledTasks.map((t) => {
                  const proj = projectById.get(t.projectId);
                  return (
                    <div
                      key={t.id}
                      onClick={() => setOpenTaskId(t.id)}
                      className="rounded-xl border border-line bg-surface p-3 space-y-2 cursor-pointer hover:border-line-strong"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-mono font-bold text-muted">
                            {proj ? `${proj.key}-${t.number}` : `#${t.number}`}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-500/15 text-slate-600 border border-slate-500/30">
                            <Ban className="h-2.5 w-2.5" />
                            Đã hủy
                          </span>
                        </div>
                        <span className="text-[10.5px] font-mono text-muted">
                          {t.cancelledAt ? formatCancelledAtVi(t.cancelledAt) : ""}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-foreground line-clamp-2">{t.title}</div>
                      {t.cancelReason && (
                        <div className="rounded-lg bg-slate-500/8 border border-slate-500/20 px-2.5 py-1.5 text-[11px] text-muted">
                          Lý do: {t.cancelReason}
                        </div>
                      )}
                      <div className="flex items-center justify-between text-[11px] text-muted pt-1 border-t border-line/50">
                        <span>{t.assignee ? t.assignee.name : "Chưa giao"}</span>
                        <span className="font-semibold text-accent">Mở chi tiết →</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : (
        <>
      {/* Mobile Column Quick Switcher Tab Bar (< lg) */}
      <div className="lg:hidden flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 border-b border-line bg-surface/70 backdrop-blur-md overflow-x-auto no-scrollbar shrink-0">
        {BOARD_COLUMN_STATUSES.map((status) => {
          const count = (tasksByStatus[status.id] ?? []).length;
          const isSelected = activeMobileColumn === status.id;
          return (
            <button
              key={status.id}
              type="button"
              onClick={() => scrollToMobileColumn(status.id)}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap transition-all border shrink-0 cursor-pointer",
                isSelected
                  ? "bg-surface-3 border-accent text-accent shadow-sm ring-1 ring-accent/40"
                  : "bg-surface-2/60 border-line text-muted hover:text-foreground"
              )}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: status.color }} />
              <span>{status.label}</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-surface text-muted border border-line/60">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Kanban Board Viewport — cột trạng thái dùng chung (STATUSES) cho mọi dự án */}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetectionStrategy}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div
          ref={boardContainerRef}
          onScroll={handleBoardScroll}
          className="flex flex-1 min-h-0 w-full gap-3 sm:gap-3.5 md:gap-4 overflow-x-auto p-2.5 sm:p-3 md:p-3.5 px-3 sm:px-4 snap-x snap-mandatory touch-pan-x no-scrollbar overflow-y-hidden select-none pb-3"
        >
          {BOARD_COLUMN_STATUSES.map((status) => (
            <BoardColumn
              key={status.id}
              status={status}
              tasks={tasksByStatus[status.id] ?? []}
              onAddTask={() => openNewTask(status.id)}
              onTaskClick={(id) => setOpenTaskId(id)}
              membersByProject={membersByProject}
              onAssign={quickAssign}
              projectTags={projectTags}
              readOnlyProjectIds={readOnlyProjectIds}
            />
          ))}
        </div>

        {/* Portal ra body: tổ tiên có transform/filter làm overlay (position fixed) lệch khỏi con trỏ */}
        {isClient && createPortal(
          <DragOverlay dropAnimation={dropAnimationConfig}>
            {activeTask ? (
              <TaskCard task={activeTask} overlay projectTag={projectTags?.[activeTask.projectId]} />
            ) : null}
          </DragOverlay>,
          document.body,
        )}
      </DndContext>
        </>
      )}

      {/* Hộp chọn dự án đích khi tạo task (chế độ xem nhiều dự án) */}
      {projectChooserOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setProjectChooserOpen(false)}
          />
          <div className="relative w-full max-w-sm rounded-2xl border border-line bg-surface p-3 shadow-2xl animate-fade-in-up space-y-2">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                <FolderKanban className="h-4 w-4 text-accent" />
                Tạo task trong dự án
              </h3>
              <button
                onClick={() => setProjectChooserOpen(false)}
                className="h-7 w-7 rounded-lg flex items-center justify-center text-muted hover:bg-surface-2 hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1 max-h-72 overflow-y-auto">
              {creatableProjects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setNewTaskProjectId(p.id);
                    setProjectChooserOpen(false);
                    setNewTaskOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-transparent px-2.5 py-2 text-left hover:bg-surface-2 hover:border-line transition-colors cursor-pointer group"
                >
                  <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-mono font-bold bg-surface-3 border border-line-strong text-muted-light">
                    {p.key}
                  </span>
                  <span className="truncate text-xs font-semibold text-foreground group-hover:text-accent transition-colors">
                    {p.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Task Detail Dialog — dùng dữ liệu của đúng dự án chứa task */}
      {openTask && openTaskProject && (
        <TaskDialog
          projectId={openTaskProject.id}
          projectName={openTaskProject.name}
          taskId={openTask.id}
          tasks={data.tasks}
          members={membersByProject[openTaskProject.id] ?? []}
          labels={data.labels.filter((l) => l.projectId === openTaskProject.id)}
          sprints={data.sprints.filter((s) => s.projectId === openTaskProject.id)}
          canEdit={!isReadOnlyTask(openTask)}
          onClose={() => {
            setOpenTaskId(null);
            // Dọn ?taskId= khỏi URL khi đóng để link không còn trỏ vào task cũ
            if (urlTaskId) {
              const url = new URL(window.location.href);
              url.searchParams.delete("taskId");
              window.history.replaceState({}, "", url.toString());
            }
          }}
          onChanged={loadBoard}
        />
      )}

      {/* New Task Dialog */}
      {newTaskProject && (
        <NewTaskDialog
          projectId={newTaskProject.id}
          open={newTaskOpen}
          defaultStatus={newTaskStatus}
          members={membersByProject[newTaskProject.id] ?? []}
          labels={data.labels.filter((l) => l.projectId === newTaskProject.id)}
          sprints={data.sprints.filter((s) => s.projectId === newTaskProject.id)}
          onOpenChange={setNewTaskOpen}
          onCreated={loadBoard}
        />
      )}

      {singleProject && (
        <>
          {/* Notion Live Hub Dialog */}
          <NotionDialog
            projectId={singleProject.id}
            open={notionOpen}
            onOpenChange={setNotionOpen}
            onImportSuccess={loadBoard}
          />

          {/* Member Management & RBAC Dialog */}
          <MemberDialog
            projectId={singleProject.id}
            open={memberOpen}
            onOpenChange={setMemberOpen}
            onMembersChanged={loadBoard}
          />
        </>
      )}

      {autoFillToast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-xl border border-emerald-500/35 bg-surface px-3.5 py-2.5 shadow-xl flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 animate-fade-in-up">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
          <span>{autoFillToast}</span>
        </div>
      )}
    </div>
  );
}
