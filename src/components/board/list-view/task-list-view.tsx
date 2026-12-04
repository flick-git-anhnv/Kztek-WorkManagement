"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type UIEvent } from "react";
import { formatDistanceToNow } from "date-fns";
import { vi } from "date-fns/locale";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, ChevronRight, ChevronsUpDown, Eye, MessageSquare } from "lucide-react";
import { priorityMeta, statusMeta, typeMeta } from "@/lib/constants";
import { isViewer } from "@/lib/permissions";
import { isTicketTask } from "@/lib/ticket-status";
import type { TaskDto } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, initials } from "@/components/ui/avatar";
import type { SortBy, SortOrder } from "@/components/board/board-toolbar";
import { PriorityIcon } from "@/components/board/priority-icon";
import { TypeIcon } from "@/components/board/type-icon";
import type { ProjectLookup } from "./bulk-edit";
import {
  formatDueDate,
  isAscending,
  isTaskOverdue,
  nextColumnSort,
  type ListColumn,
  type ListColumnId,
  type ListLookup,
  type TaskGroup,
} from "./list-model";

const GROUP_HEIGHT = 36;
const ROW_HEIGHT = 40;
const CARD_HEIGHT = 120;
const VIRTUAL_THRESHOLD = 200; // chỉ virtual scroll khi nhiều hơn số dòng này
const OVERSCAN = 400; // px
const SCROLL_STEP = 200; // px — gom sự kiện cuộn để không render lại mỗi pixel

type ListItem = { kind: "group"; group: TaskGroup; height: number } | { kind: "task"; task: TaskDto; height: number };
type Segment = { kind: "spacer"; key: string; height: number } | { kind: "item"; index: number; item: ListItem };

export type TaskListViewProps = {
  groups: TaskGroup[];
  grouped: boolean; // false = không nhóm (không có dòng tiêu đề nhóm)
  collapsed: ReadonlySet<string>;
  onToggleGroup: (key: string) => void;
  columns: ListColumn[];
  sortBy: SortBy;
  sortOrder: SortOrder;
  onSortChange: (by: SortBy, order: SortOrder) => void;
  projects: ProjectLookup;
  lookup: ListLookup;
  canSelect: boolean;
  selected: ReadonlySet<string>;
  visibleIds: string[];
  onToggle: (id: string, range?: boolean) => void;
  onSelectMany: (ids: string[], on: boolean) => void;
  onOpenTask: (id: string) => void;
  isDesktop: boolean;
};

/** Chỉ dựng các dòng đang nhìn thấy; luôn giữ tiêu đề nhóm hiện tại để dính trên đầu khi cuộn. */
function useVirtualItems(items: ListItem[]) {
  const [scrollTop, setScrollTop] = useState(0);
  const onScroll = (e: UIEvent<HTMLElement>) =>
    setScrollTop(Math.floor(e.currentTarget.scrollTop / SCROLL_STEP) * SCROLL_STEP);

  const segments: Segment[] = [];
  if (items.length <= VIRTUAL_THRESHOLD) {
    items.forEach((item, index) => segments.push({ kind: "item", index, item }));
    return { segments, onScroll };
  }

  // Cạnh dài của màn hình: luôn đủ phủ vùng nhìn, không phải theo dõi đổi kích thước cửa sổ
  const viewport = Math.max(window.screen.width, window.screen.height);
  const from = scrollTop - OVERSCAN;
  const to = scrollTop + SCROLL_STEP + viewport + OVERSCAN;
  let offset = 0;
  let pending = 0; // chiều cao các dòng bỏ qua chưa ghi thành spacer
  let currentGroup = -1; // tiêu đề nhóm gần nhất phía trên vùng nhìn
  let beforeGroup = 0; // chiều cao bỏ qua tính tới trước tiêu đề đó
  const spacer = (key: string, height: number) => height > 0 && segments.push({ kind: "spacer", key, height });

  items.forEach((item, index) => {
    const visible = offset + item.height >= from && offset <= to;
    if (visible) {
      if (segments.length === 0) {
        if (currentGroup >= 0 && item.kind === "task") {
          spacer("top", beforeGroup);
          segments.push({ kind: "item", index: currentGroup, item: items[currentGroup] });
          spacer("group", pending - beforeGroup - GROUP_HEIGHT);
        } else spacer("top", pending);
        pending = 0;
      }
      segments.push({ kind: "item", index, item });
    } else {
      if (segments.length === 0 && item.kind === "group") {
        currentGroup = index;
        beforeGroup = pending;
      }
      pending += item.height;
    }
    offset += item.height;
  });
  spacer("bottom", pending);
  return { segments, onScroll };
}

function buildItems(props: TaskListViewProps): ListItem[] {
  const height = props.isDesktop ? ROW_HEIGHT : CARD_HEIGHT;
  return props.groups.flatMap((group) => [
    ...(props.grouped ? [{ kind: "group" as const, group, height: GROUP_HEIGHT }] : []),
    ...(props.grouped && props.collapsed.has(group.key)
      ? []
      : group.tasks.map((task) => ({ kind: "task" as const, task, height }))),
  ]);
}

export function TaskListView(props: TaskListViewProps) {
  return props.isDesktop ? <TaskTable {...props} /> : <TaskCards {...props} />;
}

/** Checkbox 3 trạng thái cho tiêu đề bảng / nhóm */
function TriCheckbox({ ids, selected, label, onChange }: { ids: string[]; selected: ReadonlySet<string>; label: string; onChange: (on: boolean) => void }) {
  const count = ids.filter((id) => selected.has(id)).length;
  const all = ids.length > 0 && count === ids.length;
  const mixed = count > 0 && !all;
  return (
    <input
      type="checkbox"
      aria-label={label}
      aria-checked={mixed ? "mixed" : all}
      checked={all}
      ref={(el) => {
        if (el) el.indeterminate = mixed;
      }}
      onChange={() => onChange(!all)}
      className="h-4 w-4 rounded accent-[#F05922] cursor-pointer"
    />
  );
}

function GroupHeader({ group, props }: { group: TaskGroup; props: TaskListViewProps }) {
  const isCollapsed = props.collapsed.has(group.key);
  const ids = group.tasks.map((t) => t.id);
  return (
    <div className="flex h-full items-center gap-2 text-xs font-bold text-foreground">
      {props.canSelect && (
        <label className="flex h-9 w-9 shrink-0 items-center justify-center cursor-pointer">
          <TriCheckbox
            ids={ids}
            selected={props.selected}
            label={`Chọn nhóm ${group.label}`}
            onChange={(on) => props.onSelectMany(ids, on)}
          />
        </label>
      )}
      <button
        type="button"
        aria-expanded={!isCollapsed}
        onClick={() => props.onToggleGroup(group.key)}
        className="flex h-full min-w-0 items-center gap-2 pr-2 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {isCollapsed ? <ChevronRight className="h-4 w-4 shrink-0 text-muted" /> : <ChevronDown className="h-4 w-4 shrink-0 text-muted" />}
        {group.color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: group.color }} />}
        <span className="truncate">{group.label}</span>
        <span className="shrink-0 rounded-full bg-surface-3 px-1.5 py-0.5 text-[10px] text-muted">{group.tasks.length} task</span>
        {group.points > 0 && <span className="shrink-0 text-[11px] font-semibold text-muted tabular-nums">Σ {group.points} pts</span>}
      </button>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Bảng (>= md)
// -----------------------------------------------------------------------------
function TaskTable(props: TaskListViewProps) {
  const { columns, sortBy, sortOrder, projects, canSelect, selected, visibleIds, onToggle, onSelectMany, onOpenTask } = props;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const items = buildItems(props);
  const { segments, onScroll } = useVirtualItems(items);

  // Roving tabindex: chỉ 1 dòng đang dựng nhận Tab
  const renderedIds = segments.flatMap((s) => (s.kind === "item" && s.item.kind === "task" ? [s.item.task.id] : []));
  const tabbableId = focusId && renderedIds.includes(focusId) ? focusId : renderedIds[0];

  const codeLeft = canSelect ? 40 : 0;
  const totalWidth = codeLeft + 96 + 280 + columns.reduce((sum, c) => sum + c.width, 0);
  const colSpan = columns.length + 2 + (canSelect ? 1 : 0);

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement;
    const key = e.key.toLowerCase();
    if (canSelect && key === "a" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      onSelectMany(visibleIds, true);
      return;
    }
    const id = target.closest<HTMLElement>("[data-task-id]")?.dataset.taskId;
    if (!id || e.ctrlKey || e.metaKey || e.altKey) return;

    if (key === "arrowdown" || key === "arrowup") {
      e.preventDefault();
      const next = visibleIds[visibleIds.indexOf(id) + (key === "arrowdown" ? 1 : -1)];
      if (next) containerRef.current?.querySelector<HTMLElement>(`[data-task-id="${CSS.escape(next)}"]`)?.focus();
    } else if (canSelect && (key === "x" || (key === " " && target.tagName !== "INPUT"))) {
      e.preventDefault();
      onToggle(id, e.shiftKey);
    } else if (key === "enter" && target.tagName !== "INPUT") {
      e.preventDefault();
      onOpenTask(id);
    }
  }

  function sortHeader(label: string, column?: SortBy, alignRight = false) {
    if (!column) return label;
    const active = sortBy === column;
    const ascending = active && isAscending(sortBy, sortOrder);
    const Icon = !active ? ChevronsUpDown : ascending ? ArrowUp : ArrowDown;
    return (
      <button
        type="button"
        onClick={() => props.onSortChange(...nextColumnSort(column, sortBy, sortOrder))}
        className={cn(
          "group/sort inline-flex max-w-full items-center gap-1 uppercase tracking-wider cursor-pointer hover:text-foreground rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
          alignRight && "flex-row-reverse"
        )}
      >
        <span className="truncate">{label}</span>
        <Icon
          className={cn(
            "h-3 w-3 shrink-0",
            active ? "text-accent" : "opacity-0 group-hover/sort:opacity-60 group-focus-visible/sort:opacity-60"
          )}
        />
      </button>
    );
  }
  const ariaSort = (column?: SortBy) =>
    !column ? undefined : sortBy !== column ? "none" : isAscending(sortBy, sortOrder) ? "ascending" : "descending";

  const headClass =
    "sticky top-0 z-20 h-9 bg-surface-2 border-b border-line px-2 py-0 text-left text-[10px] uppercase tracking-wider font-bold text-muted whitespace-nowrap";

  return (
    <div
      ref={containerRef}
      onScroll={onScroll}
      onKeyDown={handleKeyDown}
      onMouseDown={(e) => e.shiftKey && e.preventDefault()} // Shift + bấm chọn đoạn: không bôi đen chữ
      // relative: giữ phần tử sr-only (absolute) nằm trong vùng cuộn, không làm cả trang có thanh cuộn
      className="relative flex-1 min-h-0 overflow-auto rounded-2xl border border-line bg-surface"
    >
      <table
        aria-label="Danh sách task"
        aria-rowcount={items.length + 1}
        className="w-full table-fixed border-separate border-spacing-0 text-xs"
        style={{ minWidth: totalWidth }}
      >
        <colgroup>
          {canSelect && <col style={{ width: 40 }} />}
          <col style={{ width: 96 }} />
          <col />
          {columns.map((c) => (
            <col key={c.id} style={{ width: c.width }} />
          ))}
        </colgroup>
        <thead>
          <tr aria-rowindex={1}>
            {canSelect && (
              <th scope="col" className={cn(headClass, "left-0 z-30 px-0")}>
                <label className="flex h-9 w-10 items-center justify-center cursor-pointer">
                  <TriCheckbox
                    ids={visibleIds}
                    selected={selected}
                    label="Chọn tất cả task đang hiển thị"
                    onChange={(on) => onSelectMany(visibleIds, on)}
                  />
                </label>
              </th>
            )}
            <th scope="col" aria-sort={ariaSort("CREATED_AT")} className={cn(headClass, "z-30")} style={{ left: codeLeft }}>
              {sortHeader("Mã", "CREATED_AT")}
            </th>
            <th scope="col" aria-sort={ariaSort("TITLE")} className={cn(headClass, "z-30")} style={{ left: codeLeft + 96 }}>
              {sortHeader("Tiêu đề", "TITLE")}
            </th>
            {columns.map((c) => (
              <th key={c.id} scope="col" aria-sort={ariaSort(c.sortBy)} className={cn(headClass, c.alignRight && "text-right")}>
                {sortHeader(c.label, c.sortBy, c.alignRight)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {segments.map((segment) => {
            if (segment.kind === "spacer") {
              return (
                <tr key={`spacer-${segment.key}`} aria-hidden="true">
                  <td colSpan={colSpan} style={{ height: segment.height, padding: 0 }} />
                </tr>
              );
            }
            const { item, index } = segment;
            if (item.kind === "group") {
              return (
                <tr key={`group-${item.group.key}`} aria-rowindex={index + 2}>
                  <td colSpan={colSpan} className="sticky top-9 z-10 h-9 p-0 bg-surface-2 border-b border-line">
                    <div className="sticky left-0 inline-flex h-[35px] max-w-[90vw]">
                      <GroupHeader group={item.group} props={props} />
                    </div>
                  </td>
                </tr>
              );
            }
            const { task } = item;
            const isSelected = selected.has(task.id);
            const project = projects.get(task.projectId);
            // Nền đặc để cột dính trái không lộ chữ khi cuộn ngang; dòng đã chọn phủ thêm lớp cam nhạt
            const cell = cn(
              "h-10 px-2 py-0 border-b border-line bg-surface group-hover/row:bg-surface-2",
              isSelected && "[background-image:linear-gradient(var(--accent-subtle),var(--accent-subtle))]"
            );
            const firstShadow = isSelected ? "shadow-[inset_3px_0_0_var(--accent)]" : undefined;
            return (
              <tr
                key={task.id}
                data-task-id={task.id}
                aria-rowindex={index + 2}
                aria-selected={canSelect ? isSelected : undefined}
                tabIndex={task.id === tabbableId ? 0 : -1}
                onFocus={() => setFocusId(task.id)}
                onClick={() => onOpenTask(task.id)}
                className="group/row cursor-pointer scroll-mt-20 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
              >
                {canSelect && (
                  <td className={cn(cell, "sticky left-0 z-[5] px-0", firstShadow)} onClick={(e) => e.stopPropagation()}>
                    <label className="flex h-[39px] w-10 items-center justify-center cursor-pointer">
                      <input
                        type="checkbox"
                        tabIndex={-1}
                        aria-label={`Chọn ${project?.key}-${task.number}: ${task.title}`}
                        checked={isSelected}
                        onChange={(e) => onToggle(task.id, (e.nativeEvent as MouseEvent).shiftKey)}
                        className="h-4 w-4 rounded accent-[#F05922] cursor-pointer"
                      />
                    </label>
                  </td>
                )}
                <td className={cn(cell, "sticky z-[5] font-mono text-[11px] font-bold text-muted whitespace-nowrap")} style={{ left: codeLeft }}>
                  <span className="flex items-center gap-1">
                    <span className="truncate">
                      {project?.key}-{task.number}
                    </span>
                    {isViewer(project?.currentRole) && (
                      <span title="Chỉ xem">
                        <Eye className="h-3 w-3" aria-label="Chỉ xem" />
                      </span>
                    )}
                  </span>
                </td>
                <td className={cn(cell, "sticky z-[5]")} style={{ left: codeLeft + 96 }}>
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-semibold text-foreground group-hover/row:text-accent" title={task.title}>
                      {task.title}
                    </span>
                    {isTicketTask(task) && <TicketChip />}
                    {task._count.comments > 0 && (
                      <span className="flex shrink-0 items-center gap-0.5 text-[10.5px] text-muted" title={`${task._count.comments} bình luận`}>
                        <MessageSquare className="h-3 w-3" />
                        {task._count.comments}
                      </span>
                    )}
                  </span>
                </td>
                {columns.map((c) => (
                  <td key={c.id} className={cn(cell, "overflow-hidden whitespace-nowrap", c.alignRight && "text-right")}>
                    {renderCell(c.id, task, props)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const EMPTY = <span className="text-muted">—</span>;

function TicketChip() {
  return (
    <span className="shrink-0 px-1.5 py-0.5 rounded-md text-[9.5px] font-mono font-semibold bg-surface-2 text-accent border border-kz-orange/30">
      Ticket KH
    </span>
  );
}

function ProjectChip({ projectKey, name }: { projectKey?: string; name?: string }) {
  return (
    <span
      className="shrink-0 rounded px-1 py-0.5 text-[9.5px] font-mono font-bold bg-surface-3 border border-line-strong text-muted-light"
      title={`Dự án: ${name}`}
    >
      {projectKey}
    </span>
  );
}

function PriorityPill({ priority }: { priority: string }) {
  const meta = priorityMeta(priority);
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap"
      style={{ backgroundColor: `${meta.color}18`, color: meta.color, border: `1px solid ${meta.color}40` }}
    >
      <PriorityIcon priority={priority} className="h-2.5 w-2.5" />
      {meta.label}
    </span>
  );
}

function StatusDot({ status }: { status: string }) {
  const meta = statusMeta(status);
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs text-foreground">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: meta.color }} />
      <span className="truncate">{meta.label}</span>
    </span>
  );
}

function DueDate({ task }: { task: TaskDto }) {
  if (!task.dueDate) return EMPTY;
  const overdue = isTaskOverdue(task);
  return (
    <span className={cn("inline-flex items-center gap-1 tabular-nums", overdue ? "text-accent font-semibold" : "text-foreground")}>
      {overdue && <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
      {overdue && <span className="sr-only">Quá hạn</span>}
      {formatDueDate(task.dueDate)}
    </span>
  );
}

function AssigneeAvatar({ task }: { task: TaskDto }) {
  if (!task.assignee) return null;
  return (
    <Avatar className="h-[22px] w-[22px]" title={`Phụ trách: ${task.assignee.name}`}>
      <AvatarFallback color={task.assignee.avatarColor} className="text-[9px] font-bold">
        {initials(task.assignee.name)}
      </AvatarFallback>
    </Avatar>
  );
}

function renderCell(column: ListColumnId, task: TaskDto, { projects, lookup }: TaskListViewProps): ReactNode {
  switch (column) {
    case "project": {
      const project = projects.get(task.projectId);
      return <ProjectChip projectKey={project?.key} name={project?.name} />;
    }
    case "type":
      return (
        <span className="flex items-center gap-1.5">
          <TypeIcon type={task.type} />
          <span className="truncate">{typeMeta(task.type).label}</span>
        </span>
      );
    case "status":
      return <StatusDot status={task.status} />;
    case "priority":
      return <PriorityPill priority={task.priority} />;
    case "assignee":
      return task.assignee ? (
        <span className="flex items-center gap-1.5" title={task.assignee.name}>
          <AssigneeAvatar task={task} />
          <span className="truncate">{task.assignee.name}</span>
        </span>
      ) : (
        EMPTY
      );
    case "sprint": {
      const sprint = task.sprintId ? lookup.sprintById.get(task.sprintId) : undefined;
      return sprint ? (
        <span className="block truncate" title={sprint.name}>
          {sprint.name}
        </span>
      ) : (
        EMPTY
      );
    }
    case "dueDate":
      return <DueDate task={task} />;
    case "storyPoints":
      return task.storyPoints === null ? EMPTY : <span className="tabular-nums">{task.storyPoints}</span>;
    case "labels":
      return (
        <span className="flex items-center gap-1" title={task.labels.map((l) => l.label.name).join(", ")}>
          {task.labels.slice(0, 2).map(({ label }) => {
            const name = label.name.toLowerCase();
            const isBug = name.includes("bug") || name.includes("lỗi");
            return (
              <span
                key={label.id}
                className={cn(
                  "truncate rounded-md border px-1.5 py-0.5 text-[10px] font-medium",
                  isBug ? "bg-accent-subtle text-accent border-kz-orange/40" : "bg-surface-2 text-muted border-line"
                )}
              >
                {label.name}
              </span>
            );
          })}
          {task.labels.length > 2 && <span className="shrink-0 text-[10px] text-muted">+{task.labels.length - 2}</span>}
        </span>
      );
    case "updatedAt":
      return (
        <span className="block truncate text-muted" title={new Date(task.updatedAt).toLocaleString("vi-VN")}>
          {formatDistanceToNow(new Date(task.updatedAt), { addSuffix: true, locale: vi })}
        </span>
      );
  }
}

// -----------------------------------------------------------------------------
// Thẻ rút gọn (< md): nhấn giữ để bắt đầu chọn
// -----------------------------------------------------------------------------
const LONG_PRESS_MS = 450;
const LONG_PRESS_MOVE = 8;

function TaskCards(props: TaskListViewProps) {
  const { projects, lookup, canSelect, selected, onToggle, onOpenTask } = props;
  const { segments, onScroll } = useVirtualItems(buildItems(props));
  const selecting = canSelect && selected.size > 0;
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const longPressed = useRef(false); // bỏ qua click phát sinh ngay sau khi nhấn giữ

  function cancelPress() {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  }
  function startPress(e: PointerEvent, id: string) {
    longPressed.current = false;
    if (!canSelect || selecting) return;
    cancelPress();
    press.current = {
      x: e.clientX,
      y: e.clientY,
      timer: setTimeout(() => {
        longPressed.current = true;
        navigator.vibrate?.(10);
        onToggle(id);
      }, LONG_PRESS_MS),
    };
  }
  function movePress(e: PointerEvent) {
    const p = press.current;
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > LONG_PRESS_MOVE) cancelPress();
  }

  return (
    <div onScroll={onScroll} className="relative flex-1 min-h-0 overflow-y-auto" role="list" aria-label="Danh sách task">
      {segments.map((segment) => {
        if (segment.kind === "spacer") return <div key={`spacer-${segment.key}`} style={{ height: segment.height }} aria-hidden="true" />;
        const { item } = segment;
        if (item.kind === "group") {
          return (
            <div key={`group-${item.group.key}`} className="sticky top-0 z-10 h-9 bg-background">
              <GroupHeader group={item.group} props={{ ...props, canSelect: selecting }} />
            </div>
          );
        }
        const { task } = item;
        const isSelected = selected.has(task.id);
        const project = projects.get(task.projectId);
        const activate = () => (selecting ? onToggle(task.id) : onOpenTask(task.id));
        return (
          <div key={task.id} role="listitem" className="h-[120px] pb-2">
            <div
              role={selecting ? "checkbox" : "button"}
              aria-checked={selecting ? isSelected : undefined}
              tabIndex={0}
              onPointerDown={(e) => startPress(e, task.id)}
              onPointerMove={movePress}
              onPointerUp={cancelPress}
              onPointerCancel={cancelPress}
              onPointerLeave={cancelPress}
              onContextMenu={(e) => longPressed.current && e.preventDefault()}
              onClick={() => {
                if (longPressed.current) longPressed.current = false;
                else activate();
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                activate();
              }}
              className={cn(
                "flex h-full flex-col justify-between overflow-hidden rounded-xl border p-3 select-none [-webkit-touch-callout:none] active:scale-[0.99] transition-transform",
                isSelected ? "border-accent bg-accent-subtle" : "border-line bg-surface"
              )}
            >
              <div className="flex items-center gap-1.5">
                {selecting && (
                  <input type="checkbox" checked={isSelected} readOnly tabIndex={-1} aria-hidden="true" className="pointer-events-none h-4 w-4 accent-[#F05922]" />
                )}
                <span className="font-mono text-[11px] font-bold text-muted">
                  {project?.key}-{task.number}
                </span>
                <TypeIcon type={task.type} />
                {lookup.projects.length > 1 && <ProjectChip projectKey={project?.key} name={project?.name} />}
                {isTicketTask(task) && <TicketChip />}
                <span className="ml-auto">
                  <PriorityPill priority={task.priority} />
                </span>
              </div>
              <div className="line-clamp-2 text-[13px] font-semibold leading-[17px] text-foreground">{task.title}</div>
              <div className="flex items-center gap-3 text-[11px]">
                <StatusDot status={task.status} />
                {task.dueDate && <DueDate task={task} />}
                {task.storyPoints !== null && <span className="shrink-0 text-muted">{task.storyPoints} pts</span>}
                <span className="ml-auto">
                  <AssigneeAvatar task={task} />
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
