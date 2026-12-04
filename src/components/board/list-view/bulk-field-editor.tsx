"use client";

import { useState, type ReactNode } from "react";
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Flag,
  Hash,
  Layers,
  Tag,
  Timer,
  User,
  UserX,
  type LucideIcon,
} from "lucide-react";
import { PRIORITIES, STATUSES, TASK_TYPES } from "@/lib/constants";
import type { LabelDto, MultiBoardData, TaskDto, UserLite } from "@/lib/types";
import type { BulkField } from "@/lib/task-bulk";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, initials } from "@/components/ui/avatar";
import { PriorityIcon } from "@/components/board/priority-icon";
import { TypeIcon } from "@/components/board/type-icon";
import type { BulkEdit } from "./bulk-edit";
import { formatDueDate, localDay } from "./list-model";

// Nội dung chọn giá trị cho từng trường (dùng trong popover desktop và bottom sheet mobile).

// Thứ tự cố định trên thanh thao tác
export const BULK_FIELDS: { id: BulkField; label: string; icon: LucideIcon }[] = [
  { id: "status", label: "Trạng thái", icon: CircleDot },
  { id: "priority", label: "Ưu tiên", icon: Flag },
  { id: "type", label: "Loại", icon: Layers },
  { id: "assigneeId", label: "Người thực hiện", icon: User },
  { id: "sprintId", label: "Sprint", icon: Timer },
  { id: "dueDate", label: "Hạn chót", icon: Calendar },
  { id: "storyPoints", label: "Story points", icon: Hash },
  { id: "labels", label: "Nhãn", icon: Tag },
];

export type BulkFieldContext = {
  tasks: TaskDto[]; // các task đang chọn
  projectCount: number;
  members: UserLite[]; // thành viên chung của mọi dự án trong lựa chọn
  sprints: MultiBoardData["sprints"]; // rỗng khi lựa chọn gồm nhiều dự án
  labels: LabelDto[];
};

const OPTION_CLASS =
  "min-h-8 max-md:min-h-11 w-full px-2 rounded-lg text-xs text-left flex items-center gap-2 hover:bg-surface-2 focus-visible:outline-none focus-visible:bg-surface-2 focus-visible:ring-1 focus-visible:ring-accent cursor-pointer";
const CHIP_CLASS =
  "h-7 max-md:h-10 px-2.5 rounded-full border border-line text-[11px] font-semibold hover:bg-surface-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
const INPUT_CLASS =
  "h-8 max-md:h-11 w-full rounded-lg border border-line bg-surface-2 px-2 text-xs text-foreground focus:outline-none focus:border-accent";
const CLEAR_CLASS = "max-md:h-11 text-xs font-bold text-accent hover:underline cursor-pointer";

const DATE_MIN = "2000-01-01";
const DATE_MAX = "2100-12-31";

function Option({ current, onClick, children }: { current?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" data-option onClick={onClick} className={OPTION_CLASS}>
      {children}
      {current && (
        <span className="ml-auto flex items-center gap-1 text-[10px] text-muted shrink-0">
          (hiện tại) <Check className="h-3.5 w-3.5 text-accent" />
        </span>
      )}
    </button>
  );
}

function ContinueButton({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children?: ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="h-8 max-md:h-11 px-3 rounded-lg bg-accent text-white text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      Tiếp tục{children}
    </button>
  );
}

export function BulkFieldEditor({
  field,
  context,
  onPick,
}: {
  field: BulkField;
  context: BulkFieldContext;
  onPick: (edit: BulkEdit) => void;
}) {
  const { tasks } = context;
  const label = BULK_FIELDS.find((f) => f.id === field)!.label;

  // Giá trị chung của lựa chọn; undefined = đang có nhiều giá trị khác nhau
  const valueOf = (t: TaskDto) =>
    field === "labels" ? null : field === "dueDate" ? t.dueDate?.slice(0, 10) ?? null : t[field] ?? null;
  const common = tasks.length > 0 && tasks.every((t) => valueOf(t) === valueOf(tasks[0])) ? valueOf(tasks[0]) : undefined;

  const pickValue: ValueProps["onPick"] = (value, describe) => onPick({ field, changes: { [field]: value }, describe });
  const change = (value: string, valueLabel: string) =>
    pickValue(value, (n) => `Đổi ${label.toLowerCase()} ${n} task → ${valueLabel}`);

  return (
    <div>
      <div className="px-2 py-1 text-[10px] uppercase font-bold text-muted">
        {label}
        {common === undefined && <span className="block normal-case font-normal">Đang có nhiều giá trị khác nhau</span>}
      </div>

      {field === "status" &&
        STATUSES.map((s) => (
          <Option key={s.id} current={common === s.id} onClick={() => change(s.id, s.label)}>
            <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
            {s.label}
          </Option>
        ))}

      {field === "priority" &&
        PRIORITIES.map((p) => (
          <Option key={p.id} current={common === p.id} onClick={() => change(p.id, p.label)}>
            <PriorityIcon priority={p.id} />
            {p.label}
          </Option>
        ))}

      {field === "type" &&
        TASK_TYPES.map((t) => (
          <Option key={t.id} current={common === t.id} onClick={() => change(t.id, t.label)}>
            <TypeIcon type={t.id} />
            {t.label}
          </Option>
        ))}

      {field === "assigneeId" && <AssigneeOptions context={context} common={common} onPick={pickValue} />}
      {field === "sprintId" && <SprintOptions sprints={context.sprints} common={common} onPick={pickValue} />}
      {field === "dueDate" && <DueDateOptions common={common} onPick={pickValue} />}
      {field === "storyPoints" && <PointsOptions common={common} onPick={pickValue} />}
      {field === "labels" && <LabelOptions context={context} onPick={onPick} />}
    </div>
  );
}

type ValueProps = {
  common: string | number | null | undefined;
  onPick: (value: string | number | null, describe: BulkEdit["describe"]) => void;
};

function AssigneeOptions({ context, common, onPick }: ValueProps & { context: BulkFieldContext }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  return (
    <>
      <input
        data-autofocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Tìm người…"
        aria-label="Tìm người thực hiện"
        className={cn(INPUT_CLASS, "mb-1")}
      />
      <Option current={common === null} onClick={() => onPick(null, (n) => `Bỏ người thực hiện của ${n} task`)}>
        <UserX className="h-4 w-4 text-muted" />
        Bỏ người thực hiện
      </Option>
      {context.members
        .filter((m) => !q || m.name.toLowerCase().includes(q) || m.email?.toLowerCase().includes(q))
        .map((m) => (
          <Option
            key={m.id}
            current={common === m.id}
            onClick={() => onPick(m.id, (n) => `Đổi người thực hiện ${n} task → ${m.name}`)}
          >
            <Avatar className="h-5 w-5">
              <AvatarFallback color={m.avatarColor} className="text-[9px]">
                {initials(m.name)}
              </AvatarFallback>
            </Avatar>
            <span className="truncate">{m.name}</span>
          </Option>
        ))}
      {context.projectCount > 1 && (
        <div className="px-2 pt-1 text-[10px] text-muted">
          Chỉ hiện người là thành viên của cả {context.projectCount} dự án đã chọn
        </div>
      )}
    </>
  );
}

function SprintOptions({ sprints, common, onPick }: ValueProps & { sprints: MultiBoardData["sprints"] }) {
  const [showCompleted, setShowCompleted] = useState(false);
  const group = (title: string, status: string) => {
    const items = sprints.filter((s) => s.status === status);
    if (items.length === 0) return null;
    return (
      <>
        {title && <div className="px-2 pt-1.5 pb-0.5 text-[10px] font-bold text-muted">{title}</div>}
        {items.map((s) => (
          <Option
            key={s.id}
            current={common === s.id}
            onClick={() => onPick(s.id, (n) => `Đổi sprint ${n} task → ${s.name}`)}
          >
            <span className="truncate">{s.name}</span>
          </Option>
        ))}
      </>
    );
  };
  return (
    <>
      <Option current={common === null} onClick={() => onPick(null, (n) => `Đổi sprint ${n} task → Không sprint`)}>
        Không sprint
      </Option>
      {group("Đang chạy", "ACTIVE")}
      {group("Lên kế hoạch", "PLANNING")}
      {sprints.some((s) => s.status === "COMPLETED") && (
        <button
          type="button"
          data-option
          aria-expanded={showCompleted}
          onClick={() => setShowCompleted(!showCompleted)}
          className={cn(OPTION_CLASS, "text-muted font-semibold")}
        >
          {showCompleted ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          Sprint đã hoàn thành
        </button>
      )}
      {showCompleted && group("", "COMPLETED")}
    </>
  );
}

function DueDateOptions({ common, onPick }: ValueProps) {
  const [value, setValue] = useState(typeof common === "string" ? common : "");
  const today = new Date();
  const inDays = (n: number) => localDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() + n));
  const quick = [
    { label: "Hôm nay", value: inDays(0) },
    { label: "Ngày mai", value: inDays(1) },
    { label: "Thứ Sáu này", value: inDays((5 - today.getDay() + 7) % 7) },
    { label: "+7 ngày", value: inDays(7) },
  ];
  const pick = (day: string) => onPick(day, (n) => `Đổi hạn chót ${n} task → ${formatDueDate(day)}`);
  return (
    <div className="space-y-2 p-2 pt-1">
      <div className="flex flex-wrap gap-1">
        {quick.map((q) => (
          <button key={q.label} type="button" onClick={() => pick(q.value)} className={CHIP_CLASS}>
            {q.label}
          </button>
        ))}
      </div>
      <input
        type="date"
        aria-label="Chọn hạn chót"
        value={value}
        min={DATE_MIN}
        max={DATE_MAX}
        onChange={(e) => setValue(e.target.value)}
        className={INPUT_CLASS}
      />
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => onPick(null, (n) => `Xóa hạn chót của ${n} task`)} className={CLEAR_CLASS}>
          Xóa hạn chót
        </button>
        <ContinueButton disabled={value < DATE_MIN || value > DATE_MAX} onClick={() => pick(value)} />
      </div>
    </div>
  );
}

function PointsOptions({ common, onPick }: ValueProps) {
  const [value, setValue] = useState(typeof common === "number" ? String(common) : "");
  const valid = /^\d{1,3}$/.test(value) && Number(value) <= 100;
  const pick = (points: number) => onPick(points, (n) => `Đổi story points ${n} task → ${points}`);
  return (
    <div className="space-y-2 p-2 pt-1">
      <div className="flex flex-wrap gap-1">
        {[0, 1, 2, 3, 5, 8, 13].map((p) => (
          <button key={p} type="button" onClick={() => pick(p)} className={CHIP_CLASS}>
            {p}
          </button>
        ))}
      </div>
      <input
        inputMode="numeric"
        aria-label="Story points (0–100)"
        placeholder="0–100"
        value={value}
        aria-invalid={value !== "" && !valid}
        onChange={(e) => setValue(e.target.value.trim())}
        className={INPUT_CLASS}
      />
      {value !== "" && !valid && (
        <div role="alert" className="text-[11px] text-accent">
          Nhập số nguyên từ 0 đến 100
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => onPick(null, (n) => `Xóa story points của ${n} task`)} className={CLEAR_CLASS}>
          Xóa story points
        </button>
        <ContinueButton disabled={!valid} onClick={() => pick(Number(value))} />
      </div>
    </div>
  );
}

function LabelOptions({ context, onPick }: { context: BulkFieldContext; onPick: (edit: BulkEdit) => void }) {
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [checked, setChecked] = useState<string[]>([]);
  const { tasks } = context;
  const countOf = (id: string) => tasks.filter((t) => t.labels.some((l) => l.label.id === id)).length;
  // Gỡ: chỉ liệt kê nhãn đang có trên lựa chọn
  const labels = mode === "add" ? context.labels : context.labels.filter((l) => countOf(l.id) > 0);

  function submit() {
    const names = context.labels.filter((l) => checked.includes(l.id)).map((l) => `«${l.name}»`);
    const text = `${names.length} nhãn ${names.join(", ")}`;
    onPick({
      field: "labels",
      changes: mode === "add" ? { addLabelIds: checked } : { removeLabelIds: checked },
      describe: (n) => (mode === "add" ? `Thêm ${text} vào ${n} task` : `Gỡ ${text} khỏi ${n} task`),
    });
  }

  return (
    <div className="space-y-1">
      <div role="radiogroup" aria-label="Thêm hoặc gỡ nhãn" className="flex rounded-lg border border-line p-0.5 mx-1">
        {(["add", "remove"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => {
              setMode(m);
              setChecked([]);
            }}
            className={cn(
              "flex-1 h-7 max-md:h-10 rounded-md text-xs font-semibold cursor-pointer",
              mode === m ? "bg-surface-3 text-foreground" : "text-muted hover:text-foreground"
            )}
          >
            {m === "add" ? "+ Thêm nhãn" : "− Gỡ nhãn"}
          </button>
        ))}
      </div>
      <div className="max-h-56 overflow-y-auto">
        {labels.map((l) => (
          <label key={l.id} className={OPTION_CLASS}>
            <input
              type="checkbox"
              data-option
              checked={checked.includes(l.id)}
              onChange={() => setChecked(checked.includes(l.id) ? checked.filter((id) => id !== l.id) : [...checked, l.id])}
              className="h-4 w-4 rounded accent-[#F05922] cursor-pointer"
            />
            <span className="truncate">{l.name}</span>
            {mode === "remove" && (
              <span className="ml-auto text-[10px] text-muted tabular-nums">
                ({countOf(l.id)}/{tasks.length})
              </span>
            )}
          </label>
        ))}
        {labels.length === 0 && (
          <div className="px-2 py-3 text-xs text-muted text-center">
            {mode === "add" ? "Dự án chưa có nhãn nào" : "Các task đã chọn không có nhãn"}
          </div>
        )}
      </div>
      <div className="flex justify-end p-1">
        <ContinueButton disabled={checked.length === 0} onClick={submit}>
          {checked.length > 0 && ` (${checked.length} nhãn)`}
        </ContinueButton>
      </div>
    </div>
  );
}
