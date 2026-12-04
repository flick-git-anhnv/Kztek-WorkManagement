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
import { Wifi, WifiOff, Users, Shield, Eye, Sparkles, X, FolderKanban, FileSpreadsheet, Info } from "lucide-react";
import { STATUSES } from "@/lib/constants";
import type { MemberDto, MultiBoardData, TaskDto, TaskProjectTag } from "@/lib/types";
import { filterBoardTasks } from "@/lib/board-filter";
import { canCreateTask, isViewer } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { BoardColumn } from "@/components/board/board-column";
import {
  BoardFilterBar,
  BoardHeaderBar,
  BoardMobileFilterSheet,
  DEFAULT_BOARD_FILTERS,
  type BoardFilters,
  type BoardView as BoardViewMode,
  type SortBy,
  type SortOrder,
} from "@/components/board/board-toolbar";
import { ColumnSettings, GroupBySelect, useListSettings } from "@/components/board/list-view/list-controls";
import { ProjectChooserDialog } from "@/components/board/project-chooser-dialog";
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
const ImportDialog = dynamic(() => import("@/components/import/import-dialog").then((m) => m.ImportDialog), {
  ssr: false,
});

const TaskListPanel = dynamic(
  () => import("@/components/board/list-view/task-list-panel").then((m) => m.TaskListPanel),
  { ssr: false, loading: () => <ListSkeleton /> }
);

function ListSkeleton() {
  return (
    <div className="flex-1 space-y-2 overflow-hidden p-3.5" aria-busy="true" aria-label="Đang tải danh sách">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="h-28 md:h-10 rounded-xl md:rounded-lg border border-line bg-surface-2 animate-pulse" />
      ))}
    </div>
  );
}

const PRIORITY_ORDER: Record<string, number> = {
  URGENT: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

const KANBAN_SORTS: SortBy[] = ["MANUAL", "PRIORITY", "DUE_DATE", "CREATED_AT", "STORY_POINTS", "TITLE"];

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

/** Gỡ ?assignee= (link thông báo giao việc) khỏi URL */
function dropAssigneeParam() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("assignee")) return;
  url.searchParams.delete("assignee");
  window.history.replaceState(null, "", url.toString());
}

export function BoardView({
  userId,
  userName,
  projects,
  memberProjectIds,
  defaultProjectId,
}: {
  userId: string;
  userName?: string;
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
  // ?assignee=me (link thông báo giao việc gộp) -> lọc việc của tôi
  const urlAssignee = searchParams.get("assignee");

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

  // Chế độ xem: URL (?view=list) -> lựa chọn gần nhất của người dùng -> Kanban
  const urlView = searchParams.get("view");
  const viewStorageKey = `kz.board.view.${userId}`;
  const storedView = useLocalStorageRaw(viewStorageKey);
  const view: BoardViewMode = (urlView ?? storedView) === "list" ? "list" : "kanban";
  const isList = view === "list";

  const [connected, setConnected] = useState(false);

  // Đổi lựa chọn dự án -> kết nối realtime cũ không còn đúng, reset trạng thái ngay trong render
  const [prevProjectsParam, setPrevProjectsParam] = useState(projectsParam);
  if (projectsParam !== prevProjectsParam) {
    setPrevProjectsParam(projectsParam);
    setConnected(false);
  }

  // URL chưa có ?projects= / ?view= (lựa chọn lấy từ localStorage / mặc định) -> ghi lên URL để chia sẻ / refresh
  // giữ nguyên, và để tab này không đổi theo khi tab khác chuyển chế độ xem
  useEffect(() => {
    if (!isClient || (urlProjects && urlView)) return;
    const url = new URL(window.location.href);
    if (!urlProjects) url.searchParams.set("projects", projectsParam);
    if (!urlView) url.searchParams.set("view", view);
    window.history.replaceState(null, "", url.toString());
  }, [isClient, urlProjects, projectsParam, urlView, view]);

  // Filters State (1 object dùng chung toolbar desktop, bottom sheet mobile, Kanban và Danh sách)
  const [filters, setFilters] = useState<BoardFilters>(() => ({
    ...DEFAULT_BOARD_FILTERS,
    sprint: urlSprintId || "ALL",
    assignee: urlAssignee === "me" ? userId : "ALL",
  }));
  const patchFilters = useCallback((patch: Partial<BoardFilters>) => setFilters((f) => ({ ...f, ...patch })), []);
  // Người dùng tự đổi bộ lọc bất kỳ: không còn đúng là "việc của tôi" theo URL -> gỡ ?assignee= (refresh không lọc lại,
  // bấm lại cùng thông báo thì URL đổi và lọc lại từ đầu)
  const changeFilters = useCallback(
    (patch: Partial<BoardFilters>) => {
      patchFilters(patch);
      dropAssigneeParam();
    },
    [patchFilters]
  );
  const {
    search,
    sprint: sprintFilter,
    assignee: assigneeFilter,
    status: statusFilter,
    priority: priorityFilter,
    time: timeFilter,
    type: typeFilter,
  } = filters;

  // Sorting State
  const [sortBy, setSortBy] = useState<SortBy>("MANUAL");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  // Sắp xếp bằng tiêu đề cột chỉ có tác dụng ở Danh sách: quay về Kanban thì trở lại "Kéo thả"
  const [columnSort, setColumnSort] = useState(false);
  const changeSort = useCallback((by: SortBy, order: SortOrder) => {
    setSortBy(by);
    setSortOrder(order);
    setColumnSort(false);
  }, []);
  const changeColumnSort = useCallback((by: SortBy, order: SortOrder) => {
    setSortBy(by);
    setSortOrder(order);
    setColumnSort(true);
  }, []);

  // Dialogs State
  const [activeTask, setActiveTask] = useState<TaskDto | null>(null);
  const [openTaskId, setOpenTaskId] = useState<string | null>(urlTaskId);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newTaskStatus, setNewTaskStatus] = useState("TODO");
  const [newTaskProjectId, setNewTaskProjectId] = useState<string | null>(null);
  // Hộp chọn dự án đích khi tạo task trong chế độ xem nhiều dự án
  const [projectChooserOpen, setProjectChooserOpen] = useState(false);
  // Import Sprint & Task: dự án đích + hộp chọn dự án khi xem nhiều dự án
  const [importOpen, setImportOpen] = useState(false);
  const [importProjectId, setImportProjectId] = useState<string | null>(null);
  const [importChooserOpen, setImportChooserOpen] = useState(false);
  // Task vừa import — để nhắc khi bộ lọc đang làm ẩn task mới
  const [importedTaskIds, setImportedTaskIds] = useState<string[]>([]);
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
    url.searchParams.delete("assignee");
    window.history.replaceState(null, "", url.toString());
    writeLocalStorage(selectionStorageKey, param);
    patchFilters({ sprint: "ALL", assignee: "ALL" });
  }

  const changeView = useCallback(
    (next: BoardViewMode) => {
      const url = new URL(window.location.href);
      url.searchParams.set("view", next);
      window.history.replaceState(null, "", url.toString());
      writeLocalStorage(viewStorageKey, next);
    },
    [viewStorageKey]
  );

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
    let closestId: string = STATUSES[0].id;
    let minDiff = Infinity;
    for (const s of STATUSES) {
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
  const wheelEnabledRef = useRef<boolean | null>(null);
  useEffect(() => {
    const el = boardContainerRef.current;
    // Chuyển Danh sách -> Kanban dựng lại khung: gắn lại handler nếu ban đầu đã có (giữ nguyên cách cuộn của Kanban)
    wheelEnabledRef.current ??= !!el;
    if (!el || !wheelEnabledRef.current) return;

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
  }, [isList]);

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
    if (urlSprintId) patchFilters({ sprint: urlSprintId });
  }

  const [prevUrlAssignee, setPrevUrlAssignee] = useState(urlAssignee);
  if (urlAssignee !== prevUrlAssignee) {
    setPrevUrlAssignee(urlAssignee);
    // Mở từ link thông báo: bỏ các bộ lọc khác để không làm ẩn mất việc vừa được giao
    if (urlAssignee === "me") setFilters({ ...DEFAULT_BOARD_FILTERS, assignee: userId });
  }

  // Về Kanban (nút chuyển, nút Back hoặc link): bỏ cách sắp xếp chỉ có ở Danh sách
  const listOnlySort = columnSort || !KANBAN_SORTS.includes(sortBy);
  if (!isList && listOnlySort) {
    setSortBy("MANUAL");
    setSortOrder("desc");
    setColumnSort(false);
  }

  const boardApiUrl = `/api/board?projects=${encodeURIComponent(projectsParam)}`;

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

  // Dự án được phép Import: tạo được task hoặc sprint (quyền server tính sẵn trong /api/board), không ở chế độ Viewer
  const importableProjects = useMemo(
    () =>
      (data?.projects ?? []).filter(
        (p) =>
          !isViewer(p.currentRole) &&
          (p.permissions ?? []).some((key) => key === "tasks.create" || key === "sprints.create")
      ),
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

  // Mở Import: 1 dự án hợp lệ -> mở thẳng; nhiều dự án -> chọn dự án đích trước
  const openImport = useCallback(() => {
    if (importableProjects.length === 0) return;
    setImportedTaskIds([]);
    if (importableProjects.length === 1) {
      setImportProjectId(importableProjects[0].id);
      setImportOpen(true);
    } else {
      setImportChooserOpen(true);
    }
  }, [importableProjects]);

  // Keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      const isTextInput = target.tagName === "INPUT" && (target as HTMLInputElement).type !== "checkbox";
      if (target && (isTextInput || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      // Phím chữ cái: không chiếm tổ hợp của trình duyệt (Ctrl+C…) và không chạy phía sau dialog đang mở
      const isLetter = /^[a-z]$/i.test(e.key);
      if (isLetter && (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role="dialog"]'))) return;

      if (e.key === "c" || e.key === "C") {
        e.preventDefault();
        openNewTask("TODO");
      } else if (e.key === "i" || e.key === "I") {
        e.preventDefault();
        openImport();
      } else if (e.key === "v" || e.key === "V") {
        e.preventDefault();
        changeView(isList ? "kanban" : "list");
      } else if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if ((e.key === "n" || e.key === "N") && singleProject) {
        // Notion Hub gắn với 1 dự án -> chỉ mở khi Board đang xem đúng 1 dự án
        e.preventDefault();
        setNotionOpen(true);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openNewTask, openImport, singleProject, changeView, isList]);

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
  const listSettings = useListSettings(userId, isMulti);

  // Kết quả lọc dùng chung cho Kanban và Danh sách
  const filteredTasks = useMemo(
    () =>
      filterBoardTasks(
        data?.tasks ?? [],
        {
          search: deferredSearch,
          sprint: sprintFilter,
          status: statusFilter,
          assignee: assigneeFilter,
          priority: priorityFilter,
          time: timeFilter,
          type: typeFilter,
        },
        (projectId) => projectById.get(projectId)?.key ?? ""
      ),
    [data?.tasks, projectById, deferredSearch, sprintFilter, statusFilter, assigneeFilter, priorityFilter, timeFilter, typeFilter]
  );

  // Kanban: chia cột & sắp xếp
  const tasksByStatus = useMemo(() => {
    const map: Record<string, TaskDto[]> = {};
    for (const s of STATUSES) map[s.id] = [];
    for (const t of filteredTasks) {
      (map[t.status] ??= []).push(t);
    }

    for (const s of STATUSES) {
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

    return map;
  }, [filteredTasks, sortBy, sortOrder]);

  const hasHiddenImported = useMemo(() => {
    if (importedTaskIds.length === 0 || !data) return false;
    const visible = new Set(filteredTasks.map((t) => t.id));
    const imported = new Set(importedTaskIds);
    return data.tasks.some((t) => imported.has(t.id) && !visible.has(t.id));
  }, [importedTaskIds, data, filteredTasks]);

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
    setFilters(DEFAULT_BOARD_FILTERS);
    dropAssigneeParam();
    setSortBy("MANUAL");
    setSortOrder("desc");
    setColumnSort(false);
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
      : STATUSES.some((s) => s.id === overId)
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
      : STATUSES.some((s) => s.id === overId)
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
      if (!res.ok) loadBoard();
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
        {isClient && isList ? (
          <ListSkeleton />
        ) : (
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
        )}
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
  const importProject = importProjectId ? projectById.get(importProjectId) ?? null : null;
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
      <BoardHeaderBar
        projectPicker={projectPicker}
        statusBadges={
          <>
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
          </>
        }
        projectActions={
          // Thành viên & Notion Hub gắn với 1 dự án -> chỉ hiện khi đang xem đúng 1 dự án
          singleProject ? (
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
          ) : null
        }
        canImport={importableProjects.length > 0}
        onImport={openImport}
        canCreate={creatableProjects.length > 0}
        onNewTask={() => openNewTask("TODO")}
      />

      {/* Filter & Sorting Control Toolbar (desktop + hàng tìm kiếm mobile) */}
      <BoardFilterBar
        view={view}
        onViewChange={changeView}
        filters={filters}
        onFiltersChange={changeFilters}
        sprintOptions={sprintOptions}
        assigneeOptions={assigneeOptions}
        isMulti={isMulti}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={changeSort}
        activeFilterCount={activeFilterCount}
        onResetFilters={resetFilters}
        searchInputRef={searchInputRef}
        listControls={
          isList ? (
            <>
              <GroupBySelect
                value={listSettings.groupBy}
                onChange={listSettings.setGroupBy}
                isMulti={isMulti}
                className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl"
              />
              <ColumnSettings
                hidden={listSettings.hiddenColumns}
                onChange={listSettings.setHiddenColumns}
                isMulti={isMulti}
              />
            </>
          ) : undefined
        }
        onOpenMobileFilter={() => setMobileFilterOpen(true)}
      />

      {/* Mobile Filter & Sort Bottom Sheet (< sm) */}
      <BoardMobileFilterSheet
        view={view}
        extra={
          isList ? (
            <GroupBySelect
              value={listSettings.groupBy}
              onChange={listSettings.setGroupBy}
              isMulti={isMulti}
              className="h-10 w-full text-xs bg-surface border border-line rounded-lg"
            />
          ) : undefined
        }
        open={mobileFilterOpen}
        onClose={() => setMobileFilterOpen(false)}
        filters={filters}
        onFiltersChange={changeFilters}
        sprintOptions={sprintOptions}
        assigneeOptions={assigneeOptions}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={changeSort}
        activeFilterCount={activeFilterCount}
        onResetFilters={resetFilters}
      />

      {/* Sau Import: task mới có thể đang bị ẩn bởi bộ lọc */}
      {hasHiddenImported && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 border-b border-line bg-accent-subtle px-4 py-1.5 text-xs text-foreground shrink-0"
        >
          <Info className="h-3.5 w-3.5 text-accent shrink-0" />
          <span>Một số task mới đang bị ẩn bởi bộ lọc</span>
          <button type="button" onClick={resetFilters} className="font-bold text-accent hover:underline cursor-pointer">
            Xóa lọc
          </button>
          <button
            type="button"
            onClick={() => setImportedTaskIds([])}
            aria-label="Đóng"
            className="h-6 w-6 rounded-md flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-2 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {isList && (
        <TaskListPanel
          key={projectsParam} // đổi dự án -> bỏ chọn
          data={data}
          tasks={filteredTasks}
          groupBy={listSettings.groupBy}
          columns={listSettings.columns}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSortChange={changeColumnSort}
          onOpenTask={setOpenTaskId}
          onResetFilters={resetFilters}
          onNewTask={creatableProjects.length > 0 ? () => openNewTask("TODO") : undefined}
          onImport={importableProjects.length > 0 ? openImport : undefined}
          onChanged={loadBoard}
        />
      )}

      {/* Mobile Column Quick Switcher Tab Bar (< lg) */}
      {!isList && (
        <div className="lg:hidden flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 border-b border-line bg-surface/70 backdrop-blur-md overflow-x-auto no-scrollbar shrink-0">
          {STATUSES.map((status) => {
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
      )}

      {/* Kanban Board Viewport — cột trạng thái dùng chung (STATUSES) cho mọi dự án */}
      {!isList && (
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
            {STATUSES.map((status) => (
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
      )}

      {/* Hộp chọn dự án đích khi tạo task (chế độ xem nhiều dự án) */}
      <ProjectChooserDialog
        open={projectChooserOpen}
        title="Tạo task trong dự án"
        icon={FolderKanban}
        projects={creatableProjects}
        onPick={(projectId) => {
          setNewTaskProjectId(projectId);
          setProjectChooserOpen(false);
          setNewTaskOpen(true);
        }}
        onClose={() => setProjectChooserOpen(false)}
      />

      {/* Hộp chọn dự án đích khi Import (chỉ dự án được tạo task hoặc sprint) */}
      <ProjectChooserDialog
        open={importChooserOpen}
        title="Import vào dự án"
        icon={FileSpreadsheet}
        projects={importableProjects}
        onPick={(projectId) => {
          setImportProjectId(projectId);
          setImportChooserOpen(false);
          setImportOpen(true);
        }}
        onClose={() => setImportChooserOpen(false)}
      />

      {/* Import Sprint & Task từ Excel/CSV */}
      {importProject && (
        <ImportDialog
          key={importProject.id}
          open={importOpen}
          project={{ id: importProject.id, key: importProject.key, name: importProject.name }}
          userName={userName}
          canChangeProject={importableProjects.length > 1}
          onChangeProject={() => {
            setImportOpen(false);
            setImportChooserOpen(true);
          }}
          onOpenChange={setImportOpen}
          onImported={(result) => {
            loadBoard();
            setImportedTaskIds(result.tasks.flatMap((t) => (t.taskId ? [t.taskId] : [])));
          }}
          onOpenTask={(taskId) => {
            setImportOpen(false);
            setOpenTaskId(taskId);
          }}
        />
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
    </div>
  );
}
