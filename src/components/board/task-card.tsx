import { memo } from "react";
import { Calendar, MessageSquare, CheckSquare, AlertTriangle, Plus, Check, Phone } from "lucide-react";
import { format } from "date-fns";
import type { TaskDto, MemberDto, TaskProjectTag } from "@/lib/types";
import { priorityMeta, typeMeta } from "@/lib/constants";
import { Avatar, AvatarFallback, initials } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { PriorityIcon } from "./priority-icon";
import { TypeIcon } from "./type-icon";
import { AssigneeQuickSelect } from "./assignee-quick-select";

function TaskCardComponent({
  task,
  overlay,
  members,
  onAssign,
  projectTag,
}: {
  task: TaskDto;
  overlay?: boolean;
  members?: MemberDto[];
  onAssign?: (taskId: string, userId: string | null) => void;
  // Chỉ truyền khi Board đang xem nhiều dự án — hiển thị mã dự án để phân biệt
  projectTag?: TaskProjectTag;
}) {
  const priority = priorityMeta(task.priority);
  const type = typeMeta(task.type);
  const subtasks = task.subtasks ?? [];
  const labels = task.labels ?? [];
  const doneSubtasks = subtasks.filter((s) => s.done).length;
  const isOverdue = Boolean(
    task.dueDate &&
      task.status !== "DONE" &&
      task.status !== "CANCELLED" &&
      new Date(task.dueDate) < new Date()
  );
  const subtaskProgress = subtasks.length > 0 ? (doneSubtasks / subtasks.length) * 100 : 0;
  const isTicket = task.title.startsWith("[TK-");

  // The avatar/assignee slot doubles as a quick-assign trigger when members + onAssign are wired in.
  const assigneeSlot = task.assignee ? (
    <Avatar className="h-[23px] w-[23px] ring-1 ring-black/5 dark:ring-white/10 border border-background shadow-xs shrink-0" title={`Phụ trách: ${task.assignee.name}`}>
      <AvatarFallback color={task.assignee.avatarColor} className="text-[9.5px] font-bold">
        {initials(task.assignee.name)}
      </AvatarFallback>
    </Avatar>
  ) : (
    <div
      className="flex h-[23px] w-[23px] shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong text-muted/70 hover:border-accent hover:text-accent transition-colors"
      title="Chưa giao"
    >
      <Plus className="h-3 w-3" />
    </div>
  );

  return (
    <div
      className={`group relative rounded-xl border p-3 transition-all duration-200 ${
        overlay
          ? "rotate-2 scale-[1.03] shadow-2xl shadow-black/80 ring-2 ring-accent border-accent bg-surface/95 backdrop-blur-xl cursor-grabbing z-50 overflow-hidden"
          : "border-line bg-surface/80 hover:bg-surface hover:border-line-strong hover:shadow-md shadow-xs cursor-grab active:cursor-grabbing active:scale-[0.98]"
      }`}
    >
      {/* Priority strip — the single strong color cue on the card */}
      <span className="absolute left-0 top-0 bottom-0 w-[2.5px] rounded-l-xl opacity-80" style={{ backgroundColor: priority.color }} />

      {/* Drag affordance — purely visual, the whole card stays draggable */}
      <div className="pointer-events-none absolute left-2.5 top-2.5 flex gap-0.5 opacity-0 group-hover:opacity-40 transition-opacity">
        <span className="h-[3px] w-[3px] rounded-full bg-muted" />
        <span className="h-[3px] w-[3px] rounded-full bg-muted" />
        <span className="h-[3px] w-[3px] rounded-full bg-muted" />
      </div>

      {/* Top row: Type + code & Priority — thoáng đãng, không bị cắt cụt chữ loại việc */}
      <div className="mb-1.5 flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5" title={`Loại công việc: ${type.label}`}>
          <div className="shrink-0" title={type.label}>
            <TypeIcon type={task.type} />
          </div>
          {projectTag && (
            <span
              className="shrink-0 rounded px-1 py-0.2 text-[9.5px] font-mono font-bold bg-surface-3 border border-line-strong text-muted-light"
              title={`Dự án: ${projectTag.name}`}
            >
              {projectTag.key}
            </span>
          )}
          <span className="shrink-0 text-[11px] font-mono font-bold text-muted group-hover:text-foreground transition-colors">
            #{task.number}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {task.storyPoints != null && (
            <span className="rounded-md bg-surface-2 border border-line px-1.5 py-0.5 text-[10px] font-mono font-bold text-muted">
              {task.storyPoints} pts
            </span>
          )}
          <span
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap shadow-2xs"
            style={{ backgroundColor: `${priority.color}18`, color: priority.color, border: `1px solid ${priority.color}40` }}
            title={`Độ ưu tiên: ${priority.label}`}
          >
            <PriorityIcon priority={task.priority} className="h-2.5 w-2.5" />
            {priority.label}
          </span>
        </div>
      </div>

      {/* Title with hover detail tooltip */}
      <h3
        className="mb-1.5 text-[12.5px] sm:text-[13px] font-semibold text-foreground leading-snug group-hover:text-accent transition-colors line-clamp-2"
        title={
          task.description
            ? `${task.title}\n\n📄 Mô tả: ${task.description.length > 250 ? task.description.slice(0, 250) + "..." : task.description}`
            : task.title
        }
      >
        {task.title}
      </h3>

      {/* Labels — clean neutral palette, color reserved for bug/issue */}
      {(isTicket || labels.length > 0) && (
        <div className="mb-2 flex flex-wrap items-center gap-1">
          {isTicket && (
            <span className="px-1.5 py-0.5 rounded-md text-[9.5px] font-mono font-semibold bg-surface-2 text-accent border border-accent/30">
              Ticket KH
            </span>
          )}
          {labels.slice(0, 3).map(({ label }) => {
            const isBug = label.name.toLowerCase().includes("bug") || label.name.toLowerCase().includes("lỗi");
            return (
              <span
                key={label.id}
                className={`rounded-md px-1.5 py-0.5 text-[10px] tracking-tight border font-medium ${
                  isBug
                    ? "bg-rose-500/10 text-rose-500 border-rose-500/25 font-semibold"
                    : "bg-surface-2 text-muted border-line/80 hover:bg-surface-3"
                }`}
              >
                {label.name}
              </span>
            );
          })}
        </div>
      )}

      {/* Footer: due date, comments, checklist chips + assignee — compact and tight */}
      <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-line/50">
        <div className="flex flex-wrap items-center gap-1">
          {task.dueDate && (
            <span
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold ${
                isOverdue
                  ? "bg-accent-subtle text-accent border border-accent/30 font-bold"
                  : "bg-surface-2 text-muted border border-line"
              }`}
            >
              {isOverdue ? <AlertTriangle className="h-3 w-3" /> : <Calendar className="h-3 w-3" />}
              {isOverdue ? "Quá hạn " : ""}
              {format(new Date(task.dueDate), "dd/MM")}
            </span>
          )}

          {task._count.comments > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-surface-2 border border-line px-1.5 py-0.5 text-[10.5px] font-semibold text-muted">
              <MessageSquare className="h-3 w-3" />
              {task._count.comments}
            </span>
          )}

          {subtasks.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-surface-2 border border-line px-1.5 py-0.5 text-[10.5px] font-semibold text-muted">
              <CheckSquare className="h-3 w-3" />
              {doneSubtasks}/{subtasks.length}
            </span>
          )}

          {(task.contactName || task.contactPhone) && (
            <span
              className="inline-flex items-center gap-1 rounded-md bg-blue-500/10 text-blue-500 border border-blue-500/20 px-1.5 py-0.5 text-[10px] font-semibold"
              title={`Người liên hệ: ${task.contactName || ""} ${task.contactPhone ? `(${task.contactPhone})` : ""}`}
            >
              <Phone className="h-2.5 w-2.5" />
              {task.contactName ? <span className="max-w-[70px] truncate">{task.contactName}</span> : "Liên hệ"}
            </span>
          )}
        </div>

        {members && onAssign ? (
          <AssigneeQuickSelect
            taskId={task.id}
            currentAssigneeId={task.assigneeId ?? null}
            currentAssignee={task.assignee ?? null}
            members={members}
            onAssign={onAssign}
          />
        ) : (
          assigneeSlot
        )}
      </div>

      {/* Ambient checklist progress rail along the bottom edge */}
      {subtasks.length > 0 && (
        <div className="absolute left-0 right-0 bottom-0 h-[2.5px] bg-surface-2">
          <div
            className={`h-full transition-all duration-300 ${subtaskProgress === 100 ? "bg-emerald-500" : "bg-accent"}`}
            style={{ width: `${subtaskProgress}%` }}
          />
        </div>
      )}
    </div>
  );
}

export const TaskCard = memo(TaskCardComponent, (prev, next) => {
  return (
    prev.overlay === next.overlay &&
    prev.task.id === next.task.id &&
    prev.task.title === next.task.title &&
    prev.task.status === next.task.status &&
    prev.task.priority === next.task.priority &&
    prev.task.position === next.task.position &&
    prev.task.dueDate === next.task.dueDate &&
    prev.task.startedAt === next.task.startedAt &&
    prev.task.cancelledAt === next.task.cancelledAt &&
    prev.task.cancelReason === next.task.cancelReason &&
    prev.task.storyPoints === next.task.storyPoints &&
    prev.task.assigneeId === next.task.assigneeId &&
    prev.task.contactName === next.task.contactName &&
    prev.task.contactPhone === next.task.contactPhone &&
    prev.task._count?.comments === next.task._count?.comments &&
    prev.task.subtasks?.length === next.task.subtasks?.length &&
    prev.task.labels?.length === next.task.labels?.length &&
    prev.members === next.members &&
    prev.onAssign === next.onAssign &&
    prev.projectTag === next.projectTag
  );
});
