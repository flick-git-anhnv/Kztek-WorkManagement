"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { cn } from "@/lib/utils";
import { format, formatDistanceToNow } from "date-fns";
import { vi } from "date-fns/locale";
import Link from "next/link";
import {
  Trash2,
  CheckSquare,
  Square,
  History,
  MessageSquare,
  AlertTriangle,
  Layers,
  Plus,
  Loader2,
  Check,
  LifeBuoy,
  ExternalLink,
  Link2,
  MoreHorizontal,
  UserPlus,
  ChevronRight,
  Pencil,
  Eye,
  FileText,
  X,
  User,
  Tag,
  Settings2,
  RefreshCw,
  ArrowRightLeft,
  UserCheck,
  ListPlus,
  CheckCircle2,
  RotateCcw,
  Paperclip,
  FileX,
  Sparkles,
  Ban,
  Clock,
} from "lucide-react";
import { STATUSES, PRIORITIES, TASK_TYPES, statusMeta } from "@/lib/constants";
import { invalidateTaskRelatedCaches } from "@/lib/tab-cache";
import {
  isoToLocalDatetimeInput,
  nowLocalDatetimeInput,
  formatCancelledAtVi,
} from "@/lib/date-input";
import {
  CANCEL_REASON_MIN_LENGTH,
  CANCEL_REASON_MAX_LENGTH,
} from "@/lib/task-lifecycle";
import { TaskAttachmentGallery } from "./task-attachment-gallery";
import { MentionCommentInput, RenderCommentContent } from "./mention-comment-input";
import { RichMarkdown } from "@/components/ui/rich-markdown";
import { WysiwygEditor } from "@/components/ui/wysiwyg-editor";
import type {
  TaskDto,
  MemberDto,
  LabelDto,
  SprintDto,
  CommentDto,
  ActivityDto,
} from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, initials } from "@/components/ui/avatar";
import { AssigneeQuickSelect } from "./assignee-quick-select";
import { PriorityIcon } from "./priority-icon";
import { LabelManagerDialog } from "./label-manager-dialog";
import { TypeIcon } from "./type-icon";
import { Dialog } from "primereact/dialog";
import { Dropdown } from "primereact/dropdown";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

function getActivityMeta(action?: string): {
  icon: ComponentType<{ className?: string }>;
  badgeClass: string;
  label: string;
} {
  switch (action) {
    case "CREATED":
      return {
        icon: Sparkles,
        badgeClass: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 border-emerald-500/30",
        label: "Tạo mới",
      };
    case "STATUS_CHANGED":
      return {
        icon: ArrowRightLeft,
        badgeClass: "text-blue-600 dark:text-blue-400 bg-blue-500/15 border-blue-500/30",
        label: "Chuyển trạng thái",
      };
    case "ASSIGNED":
      return {
        icon: UserCheck,
        badgeClass: "text-purple-600 dark:text-purple-400 bg-purple-500/15 border-purple-500/30",
        label: "Giao việc",
      };
    case "UPDATED":
      return {
        icon: Pencil,
        badgeClass: "text-amber-600 dark:text-amber-400 bg-amber-500/15 border-amber-500/30",
        label: "Cập nhật",
      };
    case "SUBTASK_ADDED":
      return {
        icon: ListPlus,
        badgeClass: "text-cyan-600 dark:text-cyan-400 bg-cyan-500/15 border-cyan-500/30",
        label: "Thêm việc con",
      };
    case "SUBTASK_COMPLETED":
      return {
        icon: CheckCircle2,
        badgeClass: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 border-emerald-500/30",
        label: "Hoàn thành việc con",
      };
    case "SUBTASK_REOPENED":
      return {
        icon: RotateCcw,
        badgeClass: "text-orange-600 dark:text-orange-400 bg-orange-500/15 border-orange-500/30",
        label: "Mở lại việc con",
      };
    case "SUBTASK_DELETED":
      return {
        icon: Trash2,
        badgeClass: "text-red-600 dark:text-red-400 bg-red-500/15 border-red-500/30",
        label: "Xóa việc con",
      };
    case "ATTACHMENT_ADDED":
      return {
        icon: Paperclip,
        badgeClass: "text-indigo-600 dark:text-indigo-400 bg-indigo-500/15 border-indigo-500/30",
        label: "Đính kèm tệp",
      };
    case "ATTACHMENT_REMOVED":
      return {
        icon: FileX,
        badgeClass: "text-rose-600 dark:text-rose-400 bg-rose-500/15 border-rose-500/30",
        label: "Xóa tệp đính kèm",
      };
    case "COMMENTED":
      return {
        icon: MessageSquare,
        badgeClass: "text-sky-600 dark:text-sky-400 bg-sky-500/15 border-sky-500/30",
        label: "Bình luận",
      };
    default:
      return {
        icon: History,
        badgeClass: "text-muted bg-surface-2 border-line",
        label: "Hoạt động",
      };
  }
}

function formatActivityTimestamp(rawDate: string): { display: string; full: string } {
  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) {
    return { display: "—", full: "" };
  }
  const abs = format(date, "HH:mm dd/MM/yyyy", { locale: vi });
  const rel = formatDistanceToNow(date, { locale: vi, addSuffix: true });
  const full = format(date, "HH:mm:ss dd/MM/yyyy", { locale: vi });
  return { display: `${abs} · ${rel}`, full };
}

export function TaskDialog({
  projectId,
  projectName,
  taskId,
  tasks,
  members,
  labels,
  sprints,
  canEdit = true,
  onClose,
  onChanged,
}: {
  projectId: string;
  projectName?: string;
  taskId: string;
  tasks: TaskDto[];
  members: MemberDto[];
  labels: LabelDto[];
  sprints: SprintDto[];
  canEdit?: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const task = tasks.find((t) => t.id === taskId);
  const [comments, setComments] = useState<CommentDto[]>([]);
  const [activity, setActivity] = useState<ActivityDto[]>([]);
  const [activityTotal, setActivityTotal] = useState<number>(0);
  const [loadingActivity, setLoadingActivity] = useState<boolean>(false);
  const [loadedTaskId, setLoadedTaskId] = useState<string | null>(null);
  const [newSubtask, setNewSubtask] = useState("");
  const [subtaskFeedback, setSubtaskFeedback] = useState<string | null>(null);
  const [deletingSubtaskId, setDeletingSubtaskId] = useState<string | null>(null);
  const [mobileSection, setMobileSection] = useState<"content" | "details" | "activity">("content");
  const [, setTimeTick] = useState(0);
  const [saving, setSaving] = useState(false);

  const onChangedRef = useRef(onChanged);
  useEffect(() => {
    onChangedRef.current = onChanged;
  }, [onChanged]);

  const handleSaveRef = useRef<() => void>(() => {});
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingIncludeCommentsRef = useRef(false);
  const commentsSeqRef = useRef(0);
  const activitySeqRef = useRef(0);
  const leftScrollRef = useRef<HTMLDivElement | null>(null);
  const cancelReasonInputRef = useRef<HTMLTextAreaElement | null>(null);
  const autoFilledTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Local Form State for explicit Save
  const [title, setTitle] = useState(task?.title ?? "");
  const [descriptionValue, setDescriptionValue] = useState(task?.description ?? "");
  const [status, setStatus] = useState(task?.status ?? "TODO");
  const [priority, setPriority] = useState(task?.priority ?? "MEDIUM");
  const [assigneeId, setAssigneeId] = useState<string | null>(task?.assigneeId ?? null);
  const [type, setType] = useState(task?.type ?? "TASK");
  const [dueDate, setDueDate] = useState<string | null>(
    task?.dueDate ? task.dueDate.slice(0, 10) : null
  );
  const [startDateLocal, setStartDateLocal] = useState<string>(() =>
    isoToLocalDatetimeInput(task?.startedAt)
  );
  const [cancelReason, setCancelReason] = useState<string>(task?.cancelReason ?? "");
  const [cancelReasonError, setCancelReasonError] = useState<string | null>(null);
  const [isEditingCancelReason, setIsEditingCancelReason] = useState(false);
  const [autoFilledHint, setAutoFilledHint] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [storyPoints, setStoryPoints] = useState<string | number>(
    task?.storyPoints !== null && task?.storyPoints !== undefined ? String(task.storyPoints) : ""
  );
  const [sprintId, setSprintId] = useState<string | null>(task?.sprintId ?? null);
  const [contactName, setContactName] = useState<string>(task?.contactName ?? "");
  const [contactPhone, setContactPhone] = useState<string>(task?.contactPhone ?? "");
  const [labelIds, setLabelIds] = useState<string[]>(
    task?.labels ? task.labels.map((tl) => tl.label.id) : []
  );
  const [labelManagerOpen, setLabelManagerOpen] = useState(false);

  const [currentUser, setCurrentUser] = useState<{ id: string; name: string } | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [isEditingDescription, setIsEditingDescription] = useState(false);

  // Sync state whenever task prop updates or dialog opens with a task.
  // Chỉ ghi đè form khi đổi sang task khác (task.id !== prevTask.id) để không
  // làm mất nội dung đang chỉnh sửa dở khi subtask/comment re-fetch.
  const [prevTask, setPrevTask] = useState(task);
  if (task !== prevTask) {
    const isDifferentTask = !prevTask || task?.id !== prevTask.id;
    setPrevTask(task);
    if (task && isDifferentTask) {
      setTitle(task.title);
      setDescriptionValue(task.description ?? "");
      setStatus(task.status);
      setPriority(task.priority);
      setAssigneeId(task.assigneeId ?? null);
      setType(task.type);
      setDueDate(task.dueDate ? task.dueDate.slice(0, 10) : null);
      setStartDateLocal(isoToLocalDatetimeInput(task.startedAt));
      setCancelReason(task.cancelReason ?? "");
      setCancelReasonError(null);
      setIsEditingCancelReason(false);
      setAutoFilledHint(false);
      setSaveError(null);
      setStoryPoints(
        task.storyPoints !== null && task.storyPoints !== undefined ? String(task.storyPoints) : ""
      );
      setSprintId(task.sprintId ?? null);
      setContactName(task.contactName ?? "");
      setContactPhone(task.contactPhone ?? "");
      setLabelIds(task.labels ? task.labels.map((tl) => tl.label.id) : []);
      setMobileSection("content");
      setComments([]);
      setActivity([]);
      setActivityTotal(0);
    } else if (task && !isDifferentTask) {
      if (startDateLocal === isoToLocalDatetimeInput(prevTask?.startedAt)) {
        setStartDateLocal(isoToLocalDatetimeInput(task.startedAt));
      }
      if ((cancelReason ?? "").trim() === (prevTask?.cancelReason ?? "").trim()) {
        setCancelReason(task.cancelReason ?? "");
      }
      if (status === prevTask?.status) {
        setStatus(task.status);
      }
    }
  }

  const fetchCommentsAndActivity = useCallback(
    async (opts?: { onlyActivity?: boolean }) => {
      if (!projectId || !taskId) return;
      const onlyActivity = Boolean(opts?.onlyActivity);
      const activitySeq = ++activitySeqRef.current;
      const commentsSeq = onlyActivity ? commentsSeqRef.current : ++commentsSeqRef.current;
      setLoadingActivity(true);

      try {
        const url = onlyActivity
          ? `/api/projects/${projectId}/tasks/${taskId}/comments?only=activity`
          : `/api/projects/${projectId}/tasks/${taskId}/comments`;
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();

        if (!onlyActivity && commentsSeq === commentsSeqRef.current) {
          setComments(Array.isArray(data.comments) ? data.comments : []);
        }
        if (activitySeq === activitySeqRef.current) {
          const nextActivity = Array.isArray(data.activity) ? data.activity : [];
          setActivity(nextActivity);
          setActivityTotal(
            typeof data.activityTotal === "number" ? data.activityTotal : nextActivity.length
          );
        }
      } catch {
        // Bỏ qua lỗi mạng tạm thời
      } finally {
        if (activitySeq === activitySeqRef.current) {
          setLoadingActivity(false);
        }
      }
    },
    [projectId, taskId]
  );

  const scheduleRefresh = useCallback(
    (opts?: { includeComments?: boolean }) => {
      if (opts?.includeComments) {
        pendingIncludeCommentsRef.current = true;
      }
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = setTimeout(() => {
        refreshTimerRef.current = null;
        const includeComments = pendingIncludeCommentsRef.current;
        pendingIncludeCommentsRef.current = false;
        void fetchCommentsAndActivity({ onlyActivity: !includeComments });
      }, 200);
    },
    [fetchCommentsAndActivity]
  );

  useEffect(() => {
    if (!projectId || !taskId) return;
    const controller = new AbortController();
    const activitySeq = ++activitySeqRef.current;
    const commentsSeq = ++commentsSeqRef.current;

    fetch(`/api/projects/${projectId}/tasks/${taskId}/comments`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || controller.signal.aborted) return;
        if (commentsSeq === commentsSeqRef.current) {
          setComments(Array.isArray(data.comments) ? data.comments : []);
        }
        if (activitySeq === activitySeqRef.current) {
          const nextActivity = Array.isArray(data.activity) ? data.activity : [];
          setActivity(nextActivity);
          setActivityTotal(
            typeof data.activityTotal === "number" ? data.activityTotal : nextActivity.length
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadedTaskId(taskId);
        }
      });
  return () => {
      controller.abort();
      pendingIncludeCommentsRef.current = false;
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, [projectId, taskId]);

  // Cập nhật chữ thời gian tương đối mỗi 60s khi mở dialog lâu
  useEffect(() => {
    const timer = setInterval(() => {
      setTimeTick((n) => n + 1);
    }, 60_000);
  return () => clearInterval(timer);
  }, []);

  // Lắng nghe SSE trực tiếp theo dự án để tự làm mới bình luận & lịch sử hoạt động
  useEffect(() => {
    if (!projectId || !taskId) return;
    const es = new EventSource(`/api/projects/${projectId}/stream`);
    let errorCount = 0;

    es.onopen = () => {
      errorCount = 0;
    };
    es.onerror = () => {
      errorCount++;
      if (es.readyState === EventSource.CLOSED || errorCount >= 5) {
        es.close();
      }
    };
    es.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === "TASK_CHANGED" && msg.taskId === taskId) {
          scheduleRefresh({ includeComments: true });
          onChangedRef.current();
        }
      } catch {
        // ignore
      }
    };
  return () => {
      es.close();
    };
  }, [projectId, taskId, scheduleRefresh]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data.user) setCurrentUser({ id: data.user.id, name: data.user.name });
      })
      .catch(() => {});
  return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!task) return;
    function handleTaskDialogKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "Enter")) {
        e.preventDefault();
        e.stopPropagation();
        if (canEdit) handleSaveRef.current();
        return;
      }
      if (e.key === "Escape" && isEditingDescription) {
        e.stopPropagation();
        setIsEditingDescription(false);
        setDescriptionValue(task?.description ?? "");
      }
    }
    window.addEventListener("keydown", handleTaskDialogKeyDown, true);
    return () => window.removeEventListener("keydown", handleTaskDialogKeyDown, true);
  }, [isEditingDescription, task, cancelReason, startDateLocal, canEdit]);

  useEffect(() => {
    return () => {
      if (autoFilledTimerRef.current) clearTimeout(autoFilledTimerRef.current);
    };
  }, []);

  useEffect(() => {
    handleSaveRef.current = handleSave;
  });

  if (!task) return null;

  const currentLabelIdsSorted = [...labelIds].sort().join(",");
  const originalLabelIdsSorted = task.labels ? task.labels.map((tl) => tl.label.id).sort().join(",") : "";
  const originalStoryPoints = task.storyPoints !== null && task.storyPoints !== undefined ? String(task.storyPoints) : "";
  const originalDueDate = task.dueDate ? task.dueDate.slice(0, 10) : "";
  const originalStartDateLocal = isoToLocalDatetimeInput(task.startedAt);

  const hasChanges =
    title.trim() !== (task.title || "").trim() ||
    descriptionValue.trim() !== (task.description || "").trim() ||
    status !== task.status ||
    priority !== task.priority ||
    (assigneeId || null) !== (task.assigneeId || null) ||
    type !== task.type ||
    (dueDate || "") !== originalDueDate ||
    startDateLocal !== originalStartDateLocal ||
    (cancelReason ?? "").trim() !== (task.cancelReason ?? "").trim() ||
    String(storyPoints).trim() !== originalStoryPoints ||
    (sprintId || null) !== (task.sprintId || null) ||
    contactName.trim() !== (task.contactName || "").trim() ||
    contactPhone.trim() !== (task.contactPhone || "").trim() ||
    currentLabelIdsSorted !== originalLabelIdsSorted;

  const doneSubtasks = task.subtasks.filter((s) => s.done).length;
  const subtaskProgress = task.subtasks.length > 0 ? (doneSubtasks / task.subtasks.length) * 100 : 0;
  const statusInfo = STATUSES.find((s) => s.id === status);
  const isOverdue = Boolean(
    dueDate && status !== "DONE" && status !== "CANCELLED" && new Date(dueDate) < new Date()
  );
  const isStartAfterDue = Boolean(
    startDateLocal && dueDate && startDateLocal.slice(0, 10) > dueDate
  );

  async function handleSave() {
    if (!canEdit) return;
    setSaveError(null);
    if (!title.trim()) {
      setSaveError("Tiêu đề công việc không được để trống");
      return;
    }
    if (status === "CANCELLED") {
      const trimmedReason = cancelReason.trim();
      if (trimmedReason.length < CANCEL_REASON_MIN_LENGTH) {
        setCancelReasonError(
          `Vui lòng nhập lý do hủy tối thiểu ${CANCEL_REASON_MIN_LENGTH} ký tự (không tính khoảng trắng).`
        );
        leftScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
        setTimeout(() => cancelReasonInputRef.current?.focus(), 50);
        return;
      }
      if (trimmedReason.length > CANCEL_REASON_MAX_LENGTH) {
        setCancelReasonError(`Lý do hủy không được vượt quá ${CANCEL_REASON_MAX_LENGTH} ký tự.`);
        leftScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
        setTimeout(() => cancelReasonInputRef.current?.focus(), 50);
        return;
      }
      setCancelReasonError(null);
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        description: descriptionValue.trim() || null,
        status,
        priority,
        assigneeId: assigneeId || null,
        type,
        dueDate: dueDate || null,
        startedAt: startDateLocal ? new Date(startDateLocal).toISOString() : null,
        cancelReason: status === "CANCELLED" ? cancelReason.trim() : undefined,
        storyPoints: storyPoints === "" ? null : Number(storyPoints),
        sprintId: sprintId || null,
        contactName: contactName.trim() || null,
        contactPhone: contactPhone.trim() || null,
        labelIds,
      };

      const res = await fetch(`/api/projects/${projectId}/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const json = await res.json().catch(() => null);
        const updated = json?.task as TaskDto | undefined;
        if (updated) {
          setStartDateLocal(isoToLocalDatetimeInput(updated.startedAt));
          setCancelReason(updated.cancelReason ?? "");
          setIsEditingCancelReason(false);
          setCancelReasonError(null);
        }
        if (!task?.startedAt && updated?.startedAt && status === "IN_PROGRESS") {
          setAutoFilledHint(true);
          if (autoFilledTimerRef.current) clearTimeout(autoFilledTimerRef.current);
          autoFilledTimerRef.current = setTimeout(() => setAutoFilledHint(false), 4000);
        }
        setIsEditingDescription(false);
        invalidateTaskRelatedCaches(projectId);
        scheduleRefresh();
        onChanged();
      } else {
        const data = await res.json().catch(() => ({}));
        setSaveError(data.error || "Không thể lưu thay đổi");
      }
    } catch (err) {
      console.error("Lỗi cập nhật task:", err);
      setSaveError("Lỗi kết nối máy chủ");
    } finally {
      setSaving(false);
    }
  }

  async function deleteTask() {
    if (!confirm("Bạn có chắc chắn muốn xóa vĩnh viễn task này?")) return;
    onClose();
    onChanged();
    try {
      await fetch(`/api/projects/${projectId}/tasks/${taskId}`, { method: "DELETE" });
    } catch (err) {
      console.error("Lỗi xóa task:", err);
    }
  }

  function copyLink() {
    const url = new URL(window.location.href);
    url.searchParams.set("taskId", taskId);
    navigator.clipboard.writeText(url.toString()).then(() => {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1800);
    });
  }


  async function handleAddComment(data: {
    body: string;
    parentId?: string;
    mentionedUserIds?: string[];
    mentions?: string[];
  }) {
    if (!data.body.trim()) return;
    const res = await fetch(`/api/projects/${projectId}/tasks/${taskId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (res.ok) {
      const resData = await res.json();
      setComments((prev) => [...prev, resData.comment]);
      scheduleRefresh();
      onChanged();
    }
  }

  async function addSubtask(e: React.FormEvent) {
    e.preventDefault();
    if (!newSubtask.trim()) return;
    const subtaskTitle = newSubtask.trim();
    setNewSubtask("");
    const res = await fetch(`/api/projects/${projectId}/tasks/${taskId}/subtasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: subtaskTitle }),
    });
    if (res.ok) {
      setSubtaskFeedback("Đã lưu việc con ✓");
      setTimeout(() => setSubtaskFeedback(null), 2500);
      scheduleRefresh();
      onChanged();
    }
  }

  async function toggleSubtask(subtaskId: string, done: boolean) {
    try {
      const res = await fetch(`/api/projects/${projectId}/tasks/${taskId}/subtasks/${subtaskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: !done }),
      });
      if (res.ok) {
        setSubtaskFeedback("Đã cập nhật việc con ✓");
        setTimeout(() => setSubtaskFeedback(null), 2500);
        scheduleRefresh();
        onChanged();
      }
    } catch (err) {
      console.error("Lỗi cập nhật subtask:", err);
    }
  }

  async function deleteSubtask(subtaskId: string, subtaskTitle: string) {
    if (!confirm(`Bạn có chắc chắn muốn xóa việc con "${subtaskTitle}"?`)) return;
    setDeletingSubtaskId(subtaskId);
    try {
      const res = await fetch(`/api/projects/${projectId}/tasks/${taskId}/subtasks/${subtaskId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSubtaskFeedback("Đã xóa việc con ✓");
        setTimeout(() => setSubtaskFeedback(null), 2500);
        scheduleRefresh();
        onChanged();
      } else {
        const data = await res.json().catch(() => null);
        alert(data?.error || "Không thể xóa việc con");
      }
    } catch (err) {
      console.error("Lỗi xóa subtask:", err);
      alert("Lỗi kết nối máy chủ");
    } finally {
      setDeletingSubtaskId((prev) => (prev === subtaskId ? null : prev));
    }
  }
  const isLoadingActivity = loadingActivity || loadedTaskId !== taskId;

  return (
    <>
    <Dialog
      visible={true}
      onHide={onClose}
      closable={true}
      dismissableMask={true}
      closeOnEscape={true}
      className="w-[96vw] max-w-[1400px] p-0 overflow-hidden border border-line bg-surface shadow-2xl rounded-2xl flex flex-col h-[90vh] max-h-[90vh]"
      contentClassName="p-0 overflow-hidden flex flex-col h-full bg-surface"
      header={null}
      showHeader={false}
    >
      <div className="w-full h-full flex flex-col overflow-hidden bg-surface">
        <div className="shrink-0 border-b border-line bg-surface-2/70">
          <div className="flex items-center gap-1.5 px-3.5 sm:px-4 pt-2 text-[10.5px] font-semibold text-muted">
            {projectName && (
              <>
                <span className="truncate max-w-[120px]">{projectName}</span>
                <ChevronRight className="h-3 w-3 shrink-0 opacity-60" />
              </>
            )}
            <span className="text-foreground">{statusInfo?.label ?? status}</span>
          </div>

          <div className="flex items-start justify-between gap-2.5 px-3.5 sm:px-4 py-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="shrink-0 flex items-center gap-1.5 font-bold font-mono text-accent bg-accent/15 px-2 py-0.5 rounded-md border border-accent/30 text-xs">
                <TypeIcon type={type} />#{task.number}
              </span>
              <Input
                value={title}
                disabled={!canEdit}
                onChange={(e) => setTitle(e.target.value)}
                className="min-w-0 flex-1 text-sm sm:text-base font-bold bg-transparent border-transparent hover:border-line focus:border-accent px-2 py-0.5 h-auto text-foreground"
                placeholder="Tiêu đề công việc..."
              />
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {!canEdit && (
                <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-2 border border-line text-[11px] font-semibold text-muted">
                  <Eye className="h-3 w-3" /> Chế độ chỉ xem
                </span>
              )}
              <Button
                type="button"
                onClick={handleSave}
                disabled={saving || !hasChanges || !canEdit}
                className={`h-9 sm:h-10 px-4 sm:px-5 text-xs sm:text-sm font-bold transition-all cursor-pointer gap-2 rounded-xl shadow-md ${
                  hasChanges
                    ? "bg-accent hover:bg-accent/90 text-white shadow-accent/25 ring-2 ring-accent/30"
                    : "bg-surface-2 text-muted border border-line opacity-60 cursor-not-allowed shadow-none"
                }`}
                title={hasChanges ? "Lưu thay đổi công việc (Ctrl+S)" : "Chưa có thay đổi mới"}
              >
                {saving ? (
                  <Loader2 className="h-4.5 w-4.5 animate-spin mr-0.5" />
                ) : (
                  <Check className="h-4.5 w-4.5 mr-0.5" />
                )}
                <span>{saving ? "Đang lưu..." : "Lưu thay đổi"}</span>
                {hasChanges && (
                  <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono font-bold bg-white/20 text-white rounded">
                    Ctrl+S
                  </kbd>
                )}
              </Button>
              <button
                onClick={copyLink}
                title="Sao chép liên kết task (Alt+L)"
                className="h-9 sm:h-10 w-9 sm:w-10 rounded-xl border border-line bg-surface flex items-center justify-center text-muted hover:text-foreground hover:border-line-strong transition-colors cursor-pointer"
              >
                {linkCopied ? <Check className="h-4 w-4 text-emerald-400" /> : <Link2 className="h-4 w-4" />}
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    title="Thêm thao tác"
                    className="h-9 sm:h-10 w-9 sm:w-10 rounded-xl border border-line bg-surface flex items-center justify-center text-muted hover:text-foreground hover:border-line-strong transition-colors cursor-pointer"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onClick={copyLink}>
                    <Link2 className="h-3.5 w-3.5" /> Sao chép liên kết (Alt+L)
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem destructive onClick={deleteTask}>
                    <Trash2 className="h-3.5 w-3.5" /> Xóa công việc
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <button
                onClick={onClose}
                title="Đóng (Esc)"
                className="h-9 sm:h-10 w-9 sm:w-10 rounded-xl border border-line bg-surface hover:bg-surface-2 flex items-center justify-center text-muted hover:text-foreground hover:border-line-strong transition-colors cursor-pointer ml-0.5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 px-3.5 sm:px-4 pb-2">
            <Dropdown
              value={status}
              disabled={!canEdit}
              options={STATUSES.map((s) => ({ label: s.label, value: s.id, color: s.color }))}
              onChange={(e) => {
                setStatus(e.value);
                if (e.value === "CANCELLED") {
                  setCancelReasonError(null);
                  setTimeout(() => cancelReasonInputRef.current?.focus(), 40);
                }
              }}
              className="p-dropdown-pill p-dropdown-status shadow-sm"
              style={{ backgroundColor: statusInfo?.color || "#6B7280" }}
              valueTemplate={(opt) => {
                const s = STATUSES.find((x) => x.id === (opt?.value || status));
                return (
                  <span className="inline-flex items-center gap-1.5 font-bold text-white tracking-wide">
                    {s?.id === "CANCELLED" && <Ban className="h-3 w-3 shrink-0" />}
                    <span>{s?.label || opt?.label || "Trạng thái"}</span>
                  </span>
                );
              }}
              itemTemplate={(opt) => (
                <div className="flex items-center justify-between gap-2 w-full py-0.5 text-xs font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: opt.color }} />
                    <span>{opt.label}</span>
                  </span>
                  {status === opt.value && <Check className="h-3.5 w-3.5 text-accent shrink-0" />}
                </div>
              )}
            />

            <Dropdown
              value={priority}
              options={PRIORITIES.map((p) => ({ label: p.label, value: p.id, color: p.color }))}
              onChange={(e) => setPriority(e.value)}
              panelClassName="border border-line bg-surface rounded-xl shadow-2xl p-1 text-xs min-w-[180px]"
              className="p-dropdown-pill bg-surface border border-line"
              valueTemplate={(opt) => {
                const p = PRIORITIES.find((x) => x.id === (opt?.value || priority));
  return (
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    <PriorityIcon priority={opt?.value || priority} />
                    <span>{p?.label || opt?.label}</span>
                  </div>
                );
              }}
              itemTemplate={(opt) => {
                const isSelected = priority === opt.value;
  return (
                  <div className="flex items-center justify-between gap-2 text-xs py-1 px-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <PriorityIcon priority={opt.value} />
                      <span className={`font-semibold ${isSelected ? "text-accent" : "text-foreground"}`}>{opt.label}</span>
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 text-accent shrink-0" />}
                  </div>
                );
              }}
            />

            <AssigneeQuickSelect
              variant="field"
              className="h-7 sm:h-7.5 max-w-[220px] overflow-hidden min-w-0 bg-surface rounded-full px-2.5 text-xs font-semibold shadow-2xs"
              currentAssigneeId={assigneeId}
              members={members}
              onAssign={(_, userId) => setAssigneeId(userId)}
            />

            <Dropdown
              value={type}
              options={TASK_TYPES.map((t) => ({ label: t.label, value: t.id }))}
              onChange={(e) => setType(e.value)}
              className="p-dropdown-pill bg-surface border border-line"
              valueTemplate={(opt) => {
                const t = TASK_TYPES.find((x) => x.id === (opt?.value || type));
  return (
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    <TypeIcon type={t?.id || type} />
                    <span>{t?.label || opt?.label}</span>
                  </div>
                );
              }}
              itemTemplate={(opt) => (
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <TypeIcon type={opt.value} />
                  <span>{opt.label}</span>
                </div>
              )}
            />

            {title.startsWith("[TK-") && (
              <span className="text-[10px] font-mono font-bold text-accent bg-accent/15 border border-accent/30 rounded-full px-2 py-0.5">
                Ticket KH
              </span>
            )}
          </div>
        </div>

        {/* ============ Mobile / Tablet Tabs (< lg) ============ */}
        <div className="lg:hidden shrink-0 grid grid-cols-3 gap-1 px-3 py-1.5 border-b border-line bg-surface-2/40">
          <button
            type="button"
            onClick={() => setMobileSection("content")}
            className={cn(
              "flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-bold transition-all cursor-pointer px-2",
              mobileSection === "content"
                ? "bg-surface text-accent shadow-xs border border-line"
                : "text-muted hover:text-foreground"
            )}
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Nội dung ({comments.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileSection("details")}
            className={cn(
              "flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-bold transition-all cursor-pointer px-2",
              mobileSection === "details"
                ? "bg-surface text-accent shadow-xs border border-line"
                : "text-muted hover:text-foreground"
            )}
          >
            <Settings2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Thuộc tính</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileSection("activity")}
            className={cn(
              "flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-bold transition-all cursor-pointer px-2",
              mobileSection === "activity"
                ? "bg-surface text-accent shadow-xs border border-line"
                : "text-muted hover:text-foreground"
            )}
          >
            <History className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Lịch sử ({activityTotal || activity.length})</span>
          </button>
        </div>

        {/* ============ Body: Responsive 3 Columns ============ */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px_280px] xl:grid-cols-[minmax(0,1fr)_320px_320px] lg:divide-x divide-line overflow-hidden">
          {/* Left Column: Description, Subtasks, Attachments, Comments Feed */}
          <div
            className={cn(
              mobileSection === "content" ? "flex" : "hidden lg:flex",
              "flex-col min-w-0 min-h-0 h-full overflow-hidden bg-surface"
            )}
          >
            <div ref={leftScrollRef} className="flex-1 min-h-0 p-3 sm:p-3.5 space-y-2.5 overflow-y-auto">
              {!canEdit && (
                <div className="p-2.5 rounded-xl border border-line bg-surface-2/70 flex items-center gap-2 text-xs text-muted">
                  <Eye className="h-3.5 w-3.5 shrink-0 text-accent" />
                  <span>Bạn đang xem ở chế độ <strong>Chỉ xem (Viewer)</strong> — không thể thay đổi trạng thái hoặc thông tin công việc.</span>
                </div>
              )}

              {saveError && (
                <div className="p-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span className="font-semibold">{saveError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSaveError(null)}
                    className="text-rose-500 hover:text-rose-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Banner Đã hủy / Chờ khôi phục */}
              {task.status === "CANCELLED" && (
                status === "CANCELLED" ? (
                  <div className="rounded-xl border border-slate-500/30 bg-slate-500/10 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <Ban className="h-4 w-4 text-slate-600 dark:text-slate-300 shrink-0" />
                        <span className="text-xs font-bold text-foreground">
                          Công việc này đã bị hủy
                        </span>
                        {task.cancelledAt && (
                          <span className="text-[11px] font-mono text-muted">
                            · {formatCancelledAtVi(task.cancelledAt)}
                          </span>
                        )}
                      </div>
                      {canEdit && !isEditingCancelReason && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingCancelReason(true);
                            setTimeout(() => cancelReasonInputRef.current?.focus(), 40);
                          }}
                          className="h-7 px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 rounded-lg border border-line bg-surface hover:bg-surface-2 text-foreground transition-colors cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" /> Sửa lý do
                        </button>
                      )}
                    </div>
                    {!isEditingCancelReason && task.cancelReason && (
                      <div className="text-xs text-foreground/90 bg-surface/70 rounded-lg px-2.5 py-2 border border-line whitespace-pre-wrap">
                        {task.cancelReason}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-2.5 flex items-center gap-2 text-xs text-blue-700 dark:text-blue-300">
                    <RotateCcw className="h-4 w-4 shrink-0" />
                    <span>
                      Đang chờ khôi phục sang <strong>{statusMeta(status).label}</strong> — Bấm <strong>Lưu thay đổi</strong> để hoàn tất (lịch sử hủy vẫn được giữ trong Hoạt động).
                    </span>
                  </div>
                )
              )}

              {/* Inline Cancel Reason Card */}
              {status === "CANCELLED" && (task.status !== "CANCELLED" || isEditingCancelReason) && (
                <div className="rounded-xl border border-slate-500/35 bg-surface-2/60 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label
                      htmlFor="task-cancel-reason"
                      className="text-xs font-bold text-foreground flex items-center gap-1.5"
                    >
                      <Ban className="h-3.5 w-3.5 text-slate-500" />
                      Lý do hủy công việc <span className="text-rose-500">*</span>
                    </Label>
                    <span
                      className={cn(
                        "text-[11px] font-mono",
                        cancelReason.trim().length > CANCEL_REASON_MAX_LENGTH
                          ? "text-rose-600 font-bold"
                          : "text-muted"
                      )}
                    >
                      {cancelReason.trim().length} / {CANCEL_REASON_MAX_LENGTH}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      "Thay đổi phạm vi",
                      "Trùng lặp công việc",
                      "Khách hàng tạm dừng",
                      "Không còn khả thi",
                    ].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => {
                          if (!cancelReason.trim()) {
                            setCancelReason(chip);
                          } else if (!cancelReason.includes(chip)) {
                            setCancelReason(`${cancelReason.trim()} — ${chip}`);
                          }
                          setCancelReasonError(null);
                          setTimeout(() => cancelReasonInputRef.current?.focus(), 20);
                        }}
                        className="h-6 px-2.5 text-[11px] rounded-full border border-line bg-surface hover:bg-surface-2 text-foreground/85 inline-flex items-center transition-colors cursor-pointer"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                  <textarea
                    id="task-cancel-reason"
                    ref={cancelReasonInputRef}
                    rows={3}
                    maxLength={1050}
                    disabled={!canEdit}
                    value={cancelReason}
                    aria-invalid={Boolean(cancelReasonError)}
                    aria-describedby={cancelReasonError ? "task-cancel-reason-error" : undefined}
                    onChange={(e) => {
                      setCancelReason(e.target.value);
                      if (cancelReasonError) setCancelReasonError(null);
                    }}
                    placeholder="Nhập lý do hủy công việc (tối thiểu 3 ký tự)..."
                    className={cn(
                      "w-full rounded-xl border bg-surface px-3 py-2 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2",
                      cancelReasonError
                        ? "border-rose-500 ring-2 ring-rose-500/20 focus:ring-rose-500/30"
                        : "border-line focus:border-accent focus:ring-accent/20"
                    )}
                  />
                  {cancelReasonError && (
                    <p
                      id="task-cancel-reason-error"
                      className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1"
                    >
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                      {cancelReasonError}
                    </p>
                  )}
                </div>
              )}

              {/* Customer Ticket Origin Banner */}
              {(title.startsWith("[TK-") || descriptionValue.includes("🎫 Nguồn: Báo lỗi từ khách hàng")) && (
                <div className="p-2 rounded-lg border border-accent/40 bg-accent/10 flex items-center justify-between gap-2 text-xs text-accent">
                  <div className="flex items-center gap-2">
                    <LifeBuoy className="w-3.5 h-3.5 text-accent shrink-0" />
                    <span className="font-semibold text-foreground text-[11.5px]">
                      Công việc này được tạo từ <strong>Ticket Báo lỗi Khách hàng</strong>
                    </span>
                  </div>
                  <Link
                    href={`/projects/${projectId}/tickets`}
                    className="text-xs font-bold text-accent hover:underline flex items-center gap-1 shrink-0"
                  >
                    <span>Mở Hộp Thư Ticket</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              )}

              {/* 1. Description Section */}
              <div className="space-y-1 rounded-xl border border-line bg-surface p-2.5 sm:p-3 shadow-xs">
                <div className="flex items-center justify-between">
                  <Label className="text-[11.5px] font-bold text-foreground flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-accent" />
                    Mô tả chi tiết
                  </Label>
                  <button
                    type="button"
                    onClick={() => setIsEditingDescription(!isEditingDescription)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline cursor-pointer"
                  >
                    {isEditingDescription ? (
                      <>
                        <Eye className="h-3 w-3" />
                        <span>Xem trước</span>
                      </>
                    ) : (
                      <>
                        <Pencil className="h-3 w-3" />
                        <span>Chỉnh sửa</span>
                      </>
                    )}
                  </button>
                </div>

                {isEditingDescription ? (
                  <div className="space-y-1.5 animate-fade-in-up">
                    <WysiwygEditor
                      value={descriptionValue}
                      onChange={setDescriptionValue}
                      placeholder="Thêm mô tả..."
                      minHeight="90px"
                      autoFocus
                      borderless={true}
                      onSave={() => setIsEditingDescription(false)}
                      onCancel={() => {
                        setDescriptionValue(task.description ?? "");
                        setIsEditingDescription(false);
                      }}
                    />
                    <div className="flex items-center justify-end pt-1">
                      <Button
                        type="button"
                        onClick={() => setIsEditingDescription(false)}
                        className="h-9 px-4 text-xs sm:text-sm font-bold bg-accent hover:bg-accent/90 text-white shadow-md shadow-accent/20 cursor-pointer gap-1.5 rounded-xl"
                      >
                        <Check className="h-4.5 w-4.5 mr-0.5" />
                        <span>Xong</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => setIsEditingDescription(true)}
                    className="p-2.5 sm:p-3 rounded-xl bg-surface-2/70 border border-line hover:border-line-strong transition-all min-h-[64px] max-h-[220px] overflow-y-auto cursor-pointer group relative text-xs"
                  >
                    {descriptionValue?.trim() ? (
                      <RichMarkdown content={descriptionValue} members={members} />
                    ) : (
                      <p className="text-xs text-muted italic">Chưa có mô tả chi tiết. Nhấp vào đây để thêm nội dung...</p>
                    )}
                  </div>
                )}
              </div>

              {/* 2. Danh sách việc con (Checklist) */}
              <div className="space-y-1.5 rounded-xl border border-line bg-surface p-2.5 sm:p-3 shadow-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Label className="text-[11.5px] font-bold text-foreground flex items-center gap-1.5">
                      <CheckSquare className="h-3.5 w-3.5 text-accent" />
                      Danh sách việc con (Checklist)
                    </Label>
                    <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-semibold bg-emerald-500/10 px-1.5 py-0.2 rounded border border-emerald-500/20">
                      Tự động lưu
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {subtaskFeedback && (
                      <span className="text-[10px] font-bold text-emerald-500 animate-fade-in flex items-center gap-1">
                        {subtaskFeedback}
                      </span>
                    )}
                    <span className="text-[11px] font-bold text-muted font-mono">
                      {doneSubtasks}/{task.subtasks.length}
                    </span>
                  </div>
                </div>
                {task.subtasks.length > 0 && (
                  <div className="h-1 w-full rounded-full bg-surface-2 overflow-hidden border border-line">
                    <div
                      className={`h-full transition-all duration-300 ${subtaskProgress === 100 ? "bg-emerald-500" : "bg-accent"}`}
                      style={{ width: `${subtaskProgress}%` }}
                    />
                  </div>
                )}
                {task.subtasks.length > 0 && (
                  <div className="max-h-[140px] overflow-y-auto pr-0.5 space-y-0.5">
                    {task.subtasks.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs hover:bg-surface-2/60 transition-colors group"
                      >
                        <button
                          type="button"
                          onClick={() => toggleSubtask(s.id, s.done)}
                          className="flex min-w-0 flex-1 items-center gap-2 py-0.5 text-left cursor-pointer"
                        >
                          {s.done ? (
                            <CheckSquare className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          ) : (
                            <Square className="h-3.5 w-3.5 shrink-0 text-muted group-hover:text-foreground" />
                          )}
                          <span className={`min-w-0 flex-1 truncate ${s.done ? "text-muted line-through" : "text-foreground font-medium"}`}>
                            {s.title}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSubtask(s.id, s.title)}
                          disabled={deletingSubtaskId === s.id}
                          title="Xóa việc con"
                          aria-label={`Xóa việc con ${s.title}`}
                          className="shrink-0 p-1 rounded text-muted hover:text-red-500 hover:bg-red-500/10 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer disabled:opacity-50"
                        >
                          {deletingSubtaskId === s.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <form onSubmit={addSubtask} className="flex gap-1.5 pt-0.5">
                  <Input
                    placeholder="Thêm mục việc con mới..."
                    value={newSubtask}
                    onChange={(e) => setNewSubtask(e.target.value)}
                    className="h-8.5 text-xs bg-surface rounded-xl"
                  />
                  <Button type="submit" size="sm" variant="secondary" className="h-8.5 text-xs font-semibold px-3 rounded-xl">
                    <Plus className="h-3.5 w-3.5 mr-0.5" /> Thêm
                  </Button>
                </form>
              </div>

              {/* 3. Tệp, Ảnh & Video Quay Lỗi */}
              <TaskAttachmentGallery
                projectId={projectId}
                taskId={taskId}
                attachments={task.attachments || []}
                onAttachmentChanged={() => {
                  scheduleRefresh();
                  onChanged();
                }}
              />

              {/* 4. Danh sách Bình luận (Cột Trái) */}
              <div className="space-y-2 pt-2 border-t border-line/60">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <MessageSquare className="h-3.5 w-3.5 text-accent" />
                    <span>Bình luận trao đổi</span>
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-surface-2 border border-line text-muted">
                      {comments.length}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  {comments.map((c) => (
                    <div key={c.id} className="flex gap-2">
                      <Avatar className="h-6 w-6 shrink-0 border border-white/10 mt-0.5">
                        <AvatarFallback color={c.author.avatarColor} className="text-[8.5px] font-bold">
                          {initials(c.author.name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1 rounded-lg bg-surface-2/50 p-2 border border-line">
                        <div className="mb-0.5 flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-foreground truncate">{c.author.name}</span>
                          <span className="text-[10px] text-muted shrink-0">
                            {formatDistanceToNow(new Date(c.createdAt), { locale: vi, addSuffix: true })}
                          </span>
                        </div>
                        <RenderCommentContent body={c.body} members={members} />
                      </div>
                    </div>
                  ))}
                  {comments.length === 0 && (
                    <p className="text-xs text-muted py-3 text-center rounded-xl border border-dashed border-line bg-surface-2/20">
                      Chưa có bình luận nào
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Middle Column: Properties & Comment Composer */}
          <div
            className={cn(
              mobileSection === "details" ? "flex" : "hidden lg:flex",
              "flex-col min-w-0 min-h-0 h-full overflow-hidden bg-surface-2/30"
            )}
          >
            <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-3.5 space-y-2.5">
              {!assigneeId && currentUser && (
                <button
                  type="button"
                  onClick={() => setAssigneeId(currentUser.id)}
                  className="w-full flex items-center justify-center gap-1.5 h-8 rounded-lg border border-dashed border-line-strong bg-accent-subtle text-accent text-xs font-bold hover:bg-accent/20 transition-colors cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Giao việc này cho tôi
                </button>
              )}

              {/* Thông số & Thời hạn */}
              <div className="rounded-lg border border-line bg-surface p-2.5 space-y-2.5">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted">Thông số &amp; Thời hạn</div>
                <div className="space-y-1">
                  <Label className="text-[10.5px] font-semibold text-muted flex items-center justify-between gap-1">
                    <span>Ngày bắt đầu thực hiện</span>
                    {autoFilledHint && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        Tự động ghi nhận
                      </span>
                    )}
                  </Label>
                  <div className="flex items-center gap-1">
                    <Input
                      type="datetime-local"
                      disabled={!canEdit}
                      value={startDateLocal}
                      onChange={(e) => setStartDateLocal(e.target.value)}
                      className={cn(
                        "h-8.5 text-xs bg-surface-2 px-2.5 flex-1 min-w-0 rounded-xl",
                        autoFilledHint && "ring-2 ring-emerald-500/35 border-emerald-500/50"
                      )}
                    />
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setStartDateLocal(nowLocalDatetimeInput())}
                        title="Đặt thời điểm bắt đầu là hiện tại"
                        className="h-8.5 w-8.5 shrink-0 rounded-xl border border-line bg-surface-2 hover:bg-surface-3 flex items-center justify-center text-muted hover:text-foreground transition-colors cursor-pointer"
                      >
                        <Clock className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canEdit && startDateLocal && (
                      <button
                        type="button"
                        onClick={() => setStartDateLocal("")}
                        title="Xóa ngày bắt đầu về trống"
                        className="h-8.5 w-8.5 shrink-0 rounded-xl border border-line bg-surface-2 hover:bg-rose-500/10 hover:border-rose-500/30 flex items-center justify-center text-muted hover:text-rose-600 transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-0.5">
                  <Label className="text-[10.5px] font-semibold text-muted flex items-center justify-between">
                    <span>Hạn chót hoàn thành</span>
                    {isOverdue && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-accent">
                        <AlertTriangle className="h-3 w-3" /> Quá hạn
                      </span>
                    )}
                  </Label>
                  <Input
                    type="date"
                    disabled={!canEdit}
                    value={dueDate ?? ""}
                    className={`h-8.5 text-xs bg-surface-2 px-3 w-full rounded-xl ${isOverdue ? "text-accent font-bold border-accent/40" : ""}`}
                    onChange={(e) => setDueDate(e.target.value || null)}
                  />
                  {isStartAfterDue && (
                    <div className="mt-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>Ngày bắt đầu sau hạn chót hoàn thành</span>
                    </div>
                  )}
                </div>
                <div className="space-y-0.5">
                  <Label className="text-[10.5px] font-semibold text-muted">Điểm ước lượng (Story points)</Label>
                  <Input
                    type="number"
                    disabled={!canEdit}
                    value={storyPoints}
                    className="h-8.5 text-xs bg-surface-2 font-mono px-3 w-full rounded-xl"
                    placeholder="Chưa ước lượng (—)"
                    onChange={(e) => setStoryPoints(e.target.value)}
                  />
                </div>
              </div>

              {/* Người liên hệ & SĐT (Tùy chọn) */}
              <div className="rounded-lg border border-line bg-surface p-2.5 space-y-2">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted flex items-center gap-1.5">
                  <User className="h-3 w-3 text-accent" /> Người liên hệ &amp; SĐT
                </div>
                <div className="space-y-0.5">
                  <Label className="text-[10.5px] font-semibold text-muted">Họ tên người liên hệ</Label>
                  <Input
                    type="text"
                    value={contactName}
                    placeholder="VD: Anh Nam, Khách hàng..."
                    className="h-8.5 text-xs bg-surface-2 px-3 w-full rounded-xl"
                    onChange={(e) => setContactName(e.target.value)}
                  />
                </div>
                <div className="space-y-0.5">
                  <Label className="text-[10.5px] font-semibold text-muted">Số điện thoại liên hệ</Label>
                  <Input
                    type="text"
                    value={contactPhone}
                    placeholder="VD: 0912 345 678"
                    className="h-8.5 text-xs bg-surface-2 font-mono px-3 w-full rounded-xl"
                    onChange={(e) => setContactPhone(e.target.value)}
                  />
                </div>
              </div>

              {/* Sprint */}
              <div className="rounded-lg border border-line bg-surface p-2.5 space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted flex items-center gap-1.5">
                  <Layers className="h-3 w-3" /> Kế hoạch Sprint
                </div>
                <Dropdown
                  value={sprintId ?? "none"}
                  options={[
                    { label: "Không thuộc sprint (Backlog)", value: "none", isBacklog: true },
                    ...sprints.map((s) => ({
                      label: s.name,
                      value: s.id,
                      statusText: s.status === "ACTIVE" ? "Đang chạy" : s.status === "COMPLETED" ? "Đã xong" : "Kế hoạch",
                    })),
                  ]}
                  onChange={(e) => setSprintId(e.value === "none" ? null : e.value)}
                  panelClassName="border border-line bg-surface rounded-xl shadow-2xl p-1 text-xs min-w-[240px]"
                  className="h-8.5 w-full text-xs bg-surface-2 border border-line rounded-xl"
                  valueTemplate={(opt) => {
                    const s = sprints.find((x) => x.id === (opt?.value || sprintId));
                    if (!s || (opt?.value === "none" || sprintId === "none" || !sprintId)) {
  return (
                        <div className="flex items-center gap-1.5 font-normal text-muted truncate">
                          <Layers className="h-3 w-3 text-muted shrink-0" />
                          <span className="truncate">Không thuộc sprint (Backlog)</span>
                        </div>
                      );
                    }
  return (
                      <div className="flex items-center gap-1.5 font-semibold text-foreground truncate">
                        <span className="text-xs">🚀</span>
                        <span className="truncate">{s.name}</span>
                      </div>
                    );
                  }}
                  itemTemplate={(opt) => {
                    const isSelected = (sprintId || "none") === opt.value;
                    if (opt.isBacklog) {
  return (
                        <div className="flex items-center justify-between gap-2 text-xs py-1 px-1 text-muted">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Layers className="h-3 w-3 text-muted shrink-0" />
                            <span>Không thuộc sprint (Backlog)</span>
                          </div>
                          {isSelected && <Check className="h-3.5 w-3.5 text-accent shrink-0" />}
                        </div>
                      );
                    }
  return (
                      <div className="flex items-center justify-between gap-2 text-xs py-1 px-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs">🚀</span>
                          <div className="min-w-0">
                            <span className={`font-semibold block truncate ${isSelected ? "text-accent" : "text-foreground"}`}>{opt.label}</span>
                            <span className="text-[10px] text-muted">{opt.statusText}</span>
                          </div>
                        </div>
                        {isSelected && <Check className="h-3.5 w-3.5 text-accent shrink-0 ml-1" />}
                      </div>
                    );
                  }}
                />
              </div>

              {/* Nhãn phân loại (Đồng bộ kích thước chuẩn, nhãn chọn cực nổi bật) */}
              <div className="rounded-lg border border-line bg-surface p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted flex items-center gap-1.5">
                    <Tag className="h-3 w-3 text-accent" />
                    <span>Nhãn phân loại</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLabelManagerOpen(true)}
                    className="text-[10.5px] font-semibold text-muted hover:text-accent transition-colors flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-surface-2 cursor-pointer"
                    title="Quản lý danh sách nhãn dự án"
                  >
                    <Settings2 className="h-3 w-3" />
                    <span>Quản lý</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {labels.map((l) => {
                    const isSelected = labelIds.includes(l.id);
  return (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setLabelIds((prev) => isSelected ? prev.filter((id) => id !== l.id) : [...prev, l.id])}
                        className={cn(
                          "h-6.5 px-2.5 rounded-full text-[11px] font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 select-none",
                          isSelected
                            ? "shadow-sm ring-2 ring-accent/30 font-bold text-white border-transparent"
                            : "bg-surface-2 border border-line text-muted hover:text-foreground hover:border-line-strong hover:bg-surface-3"
                        )}
                        style={{
                          backgroundColor: isSelected ? l.color : undefined,
                          borderColor: isSelected ? l.color : undefined,
                        }}
                      >
                        {isSelected ? (
                          <Check className="h-3 w-3 stroke-[3]" />
                        ) : (
                          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: l.color }} />
                        )}
                        <span>{l.name}</span>
                      </button>
                    );
                  })}
                  {labels.length === 0 && (
                    <span className="text-[11px] text-muted italic">Dự án chưa có nhãn nào. Bấm &ldquo;Quản lý&rdquo; để thêm.</span>
                  )}
                </div>
              </div>

              {/* Ô soạn thảo bình luận (Cột Giữa) */}
              <div className="rounded-lg border border-line bg-surface p-2.5 space-y-1 shadow-sm">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted flex items-center gap-1.5">
                  <MessageSquare className="h-3 w-3 text-accent" /> Viết bình luận trao đổi
                </div>
                <MentionCommentInput
                  members={members}
                  onSubmit={handleAddComment}
                  placeholder="Viết bình luận... Gõ '@' để gắn thẻ"
                />
              </div>
            </div>
          </div>

          {/* Right Column: Activity History */}
          <div
            className={cn(
              mobileSection === "activity" ? "flex" : "hidden lg:flex",
              "flex-col min-w-0 min-h-0 h-full overflow-hidden bg-surface-2/20"
            )}
          >
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2.5 border-b border-line bg-surface-2/50">
              <div className="flex items-center gap-1.5 min-w-0">
                <History className="h-3.5 w-3.5 text-accent shrink-0" />
                <span className="text-xs font-bold text-foreground truncate">
                  Lịch sử hoạt động
                </span>
                <span className="shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-surface border border-line text-muted">
                  {activityTotal > activity.length
                    ? `${activity.length}/${activityTotal}`
                    : activityTotal || activity.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void fetchCommentsAndActivity({ onlyActivity: true })}
                disabled={loadingActivity}
                title="Làm mới lịch sử hoạt động"
                aria-label="Làm mới lịch sử hoạt động"
                className="h-7 w-7 rounded-lg border border-line bg-surface hover:bg-surface-2 flex items-center justify-center text-muted hover:text-foreground transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", loadingActivity && "animate-spin")} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
              {isLoadingActivity && activity.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-accent" />
                  <span>Đang tải lịch sử...</span>
                </div>
              ) : activity.length === 0 ? (
                <div className="py-8 text-center space-y-1.5">
                  <History className="h-6 w-6 text-muted/40 mx-auto" />
                  <p className="text-xs text-muted">Chưa có lịch sử hoạt động</p>
                </div>
              ) : (
                activity.map((a) => {
                  const actorName = a.actor?.name || a.user?.name || "Thành viên";
                  const avatarColor = a.actor?.avatarColor || a.user?.avatarColor;
                  const detailText = a.detail || a.content || a.action || "đã cập nhật công việc";
                  const meta = getActivityMeta(a.action);
                  const ActionIcon = meta.icon;
                  const ts = formatActivityTimestamp(a.createdAt);
  return (
                    <div
                      key={a.id}
                      className="rounded-xl border border-line bg-surface p-2.5 space-y-1.5 hover:border-line-strong transition-colors shadow-2xs"
                    >
                      <div className="flex items-start gap-2">
                        <div className="relative shrink-0 mt-0.5">
                          <Avatar className="h-6 w-6 border border-white/10">
                            <AvatarFallback color={avatarColor} className="text-[8.5px] font-bold">
                              {initials(actorName)}
                            </AvatarFallback>
                          </Avatar>
                          <span
                            title={meta.label}
                            className={cn(
                              "absolute -bottom-1 -right-1 h-4 w-4 rounded-full border ring-2 ring-surface flex items-center justify-center shadow-xs",
                              meta.badgeClass
                            )}
                          >
                            <ActionIcon className="h-2.5 w-2.5" />
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 text-xs leading-relaxed break-words">
                          <span className="font-bold text-foreground">{actorName}</span>{" "}
                          <span className="text-muted-light">{detailText}</span>
                        </div>
                      </div>

                      <div
                        title={ts.full}
                        className="pl-8 text-[10.5px] text-muted font-medium"
                      >
                        {ts.display}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </Dialog>

      {task && (
        <LabelManagerDialog
          projectId={task.projectId}
          labels={labels}
          open={labelManagerOpen}
          onOpenChange={setLabelManagerOpen}
          onLabelsChanged={onChanged}
        />
      )}
    </>
  );
}
