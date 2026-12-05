"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusPill, type StatusPillTone } from "@/components/ui/status-pill";
import { importRowLabel } from "@/components/import/import-report-excel";
import type { ImportApiResponse, ImportIssue } from "@/lib/import/validate";

// =============================================================================
// Bước 2 của hộp thoại Import: thẻ thống kê (= bộ lọc), tab Tasks/Sprints, chip lọc nhanh, bảng từng dòng
// =============================================================================

export type PreviewFilter = "ALL" | "VALID" | "NEW" | "REUSE" | "WARN" | "DUP" | "ERROR";
type PreviewTab = "tasks" | "sprints";
type PreviewRow = ImportApiResponse["tasks"][number] | ImportApiResponse["sprints"][number];

export function previewCounts(summary: ImportApiResponse["summary"]) {
  const s = summary.sprints;
  const t = summary.tasks;
  return {
    newCount: s.created + t.created,
    reuse: s.reused,
    dup: s.dupFile + t.dupFile + t.dupExisting,
    error: s.errors + t.errors,
    warn: s.warnings + t.warnings,
  };
}

function matchFilter(row: PreviewRow, filter: PreviewFilter): boolean {
  switch (filter) {
    case "NEW":
      return row.result === "NEW";
    case "REUSE":
      return row.result === "REUSE";
    case "VALID":
      return row.result === "NEW" || row.result === "REUSE";
    case "WARN":
      return row.warn;
    case "DUP":
      return row.result === "DUP";
    case "ERROR":
      return row.result === "ERROR";
    default:
      return true;
  }
}

const LABEL_TONE: Record<string, StatusPillTone> = {
  "Tạo mới": "ok",
  "Dùng lại": "reuse",
  "Cảnh báo": "warn",
  Trùng: "dup",
  Lỗi: "error",
};
const LABEL_TEXT: Record<string, string> = {
  "Tạo mới": "Mới",
  "Dùng lại": "Dùng lại",
  "Cảnh báo": "Cảnh báo",
  Trùng: "Trùng",
  Lỗi: "Lỗi",
};

export function ResultPill({ row }: { row: { result: string; warn: boolean } }) {
  const label = importRowLabel(row);
  return <StatusPill tone={LABEL_TONE[label]}>{LABEL_TEXT[label]}</StatusPill>;
}

// -----------------------------------------------------------------------------
// Thẻ thống kê
// -----------------------------------------------------------------------------
const CARD_BORDER: Record<string, string> = {
  NEW: "border-l-kz-navy-2",
  REUSE: "border-l-kz-lavender",
  DUP: "border-l-kz-gray",
  ERROR: "border-l-accent",
  WARN: "border-l-kz-peach",
};

function SummaryCards({
  summary,
  active,
  onToggle,
}: {
  summary: ImportApiResponse["summary"];
  active: PreviewFilter;
  onToggle: (kind: PreviewFilter) => void;
}) {
  const c = previewCounts(summary);
  const cards: { kind: PreviewFilter; title: string; value: number; note: string }[] = [
    { kind: "NEW", title: "Mới", value: c.newCount, note: "sẽ tạo" },
    { kind: "REUSE", title: "Dùng lại", value: c.reuse, note: "sprint cũ" },
    { kind: "DUP", title: "Trùng", value: c.dup, note: "bỏ qua" },
    { kind: "ERROR", title: "Lỗi", value: c.error, note: "bỏ qua" },
    { kind: "WARN", title: "Cảnh báo", value: c.warn, note: "vẫn nhập" },
  ];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
      {cards.map((card, i) => {
        const pressed = active === card.kind;
        return (
          <button
            key={card.kind}
            type="button"
            aria-pressed={pressed}
            onClick={() => onToggle(pressed ? "ALL" : card.kind)}
            className={cn(
              "rounded-xl border border-line border-l-[3px] bg-surface-2 p-3 text-left cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              CARD_BORDER[card.kind],
              pressed && "ring-2 ring-accent border-transparent",
              card.value === 0 && !pressed && "opacity-60",
              i === cards.length - 1 && "col-span-2 sm:col-span-1"
            )}
          >
            <div className="text-[11px] font-bold text-muted">{card.title}</div>
            <div className={cn("text-xl font-bold tabular-nums", card.kind === "ERROR" && card.value > 0 ? "text-accent" : "text-foreground")}>
              {card.value}
            </div>
            <div className="text-[11px] text-muted">{card.note}</div>
          </button>
        );
      })}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Ô bảng: giá trị đã chuẩn hoá, tô cam ô lỗi, tô peach ô cảnh báo, giá trị mặc định in nghiêng
// -----------------------------------------------------------------------------
function fieldLevel(issues: ImportIssue[], field: string): "error" | "warn" | null {
  if (issues.some((i) => i.field === field && i.level === "error")) return "error";
  if (issues.some((i) => i.field === field && i.level === "warn")) return "warn";
  return null;
}

// Cột dính trái: nền đặc để không lộ chữ khi cuộn ngang; ô lỗi phủ thêm lớp cam nhạt bằng inset shadow
const STICKY_NAME = "lg:sticky lg:left-[168px] lg:z-[1] font-semibold bg-surface";
const STICKY_TINT = "bg-surface shadow-[inset_0_0_0_999px_var(--accent-subtle)]";

function Cell({
  value,
  level,
  isDefault,
  className,
}: {
  value: string;
  level: "error" | "warn" | null;
  isDefault?: boolean;
  className?: string;
}) {
  return (
    <td
      className={cn(
        "px-2 py-2 align-top",
        level === "error" && "bg-accent-subtle text-accent font-semibold",
        level === "warn" && "bg-kz-peach/15",
        className,
        className?.includes("sticky") && level === "error" && STICKY_TINT
      )}
    >
      {level === "error" && value ? (
        <span className="break-words">«{value}»</span>
      ) : value ? (
        <span className={cn("break-words", isDefault && "text-muted italic")}>
          {value}
          {isDefault && " (mặc định)"}
        </span>
      ) : (
        <span className="text-muted">—</span>
      )}
    </td>
  );
}

function ReasonCell({
  row,
  projectId,
  expanded,
  onExpand,
}: {
  row: PreviewRow;
  projectId: string;
  expanded: boolean;
  onExpand: () => void;
}) {
  const existing = row.sheet === "Tasks" ? row.existingTask : undefined;
  const messages = row.issues.map((i) => i.message);
  const shown = expanded ? messages : messages.slice(0, 2);
  return (
    <td className="px-2 py-2 align-top text-[11px] leading-relaxed">
      {existing ? (
        <span>
          Trùng với task đã có{" "}
          <a
            href={`/board?projects=${projectId}&taskId=${existing.id}`}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-0.5 font-mono font-bold text-accent underline-offset-2 hover:underline"
          >
            {existing.key}
            <ExternalLink className="h-3 w-3" />
          </a>
        </span>
      ) : (
        <>
          {shown.map((m, i) => (
            <div key={i} className="break-words">
              {m}
            </div>
          ))}
          {!expanded && messages.length > 2 && (
            <button type="button" onClick={onExpand} className="font-semibold text-kz-ink hover:underline cursor-pointer">
              +{messages.length - 2} lý do khác
            </button>
          )}
        </>
      )}
    </td>
  );
}

const TH = "px-2 py-2 text-left font-bold whitespace-nowrap";

// -----------------------------------------------------------------------------
// Bước 2: tổng thể
// -----------------------------------------------------------------------------
export function ImportPreview({ preview }: { preview: ImportApiResponse }) {
  const [tab, setTab] = useState<PreviewTab>(preview.tasks.length > 0 ? "tasks" : "sprints");
  const [filter, setFilter] = useState<PreviewFilter>("ALL");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const rows: PreviewRow[] = tab === "tasks" ? preview.tasks : preview.sprints;
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) => matchFilter(r, filter) && (!q || (r.sheet === "Tasks" ? r.title : r.name).toLowerCase().includes(q))
    );
  }, [rows, filter, search]);

  const hasError = (list: PreviewRow[]) => list.some((r) => r.result === "ERROR");
  const chips: { id: PreviewFilter; label: string }[] = [
    { id: "ALL", label: "Tất cả" },
    { id: "VALID", label: "Hợp lệ" },
    { id: "WARN", label: "Cảnh báo" },
    { id: "DUP", label: "Trùng" },
    { id: "ERROR", label: "Lỗi" },
  ];
  const projectId = preview.project.id;

  return (
    <div className="space-y-3">
      <SummaryCards summary={preview.summary} active={filter} onToggle={setFilter} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Sheet dữ liệu" className="flex items-center gap-3 border-b border-line">
          {(
            [
              { id: "tasks", label: "Tasks", list: preview.tasks },
              { id: "sprints", label: "Sprints", list: preview.sprints },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "-mb-px flex items-center gap-1.5 border-b-2 px-1 pb-1.5 text-xs cursor-pointer",
                tab === t.id ? "border-accent text-foreground font-bold" : "border-transparent text-muted hover:text-foreground"
              )}
            >
              {t.label}
              <span className="rounded-full bg-surface-3 px-1.5 text-[10px]">{t.list.length}</span>
              {hasError(t.list as PreviewRow[]) && <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-label="Có dòng lỗi" />}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((c) => {
            const active = filter === c.id;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(c.id)}
                className={cn(
                  "h-7 px-2.5 rounded-full border text-[11px] font-semibold cursor-pointer transition-colors",
                  active
                    ? "bg-surface-3 text-foreground border-kz-orange/50 [[data-theme=light]_&]:bg-kz-navy [[data-theme=light]_&]:text-white [[data-theme=light]_&]:border-kz-navy"
                    : "border-line text-muted hover:text-foreground hover:bg-surface-2"
                )}
              >
                {c.label}
              </button>
            );
          })}
          <div className="relative">
            <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên"
              aria-label="Tìm theo tên"
              className="h-7 w-40 rounded-full border border-line bg-surface pl-7 pr-2.5 text-[11px] text-foreground placeholder:text-muted focus:outline-none focus:border-accent"
            />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-line overflow-auto max-h-[52vh]">
        {visible.length === 0 ? (
          <div className="text-muted text-xs py-10 text-center">Không có dòng nào ở nhóm này.</div>
        ) : tab === "tasks" ? (
          <table className="w-full min-w-[1180px] table-fixed text-xs">
            <colgroup>
              <col className="w-14" />
              <col className="w-28" />
              <col className="w-60" />
              <col className="w-28" />
              <col className="w-[150px]" />
              <col className="w-[100px]" />
              <col className="w-[140px]" />
              <col className="w-[120px]" />
              <col className="w-[100px]" />
              <col className="w-16 hidden lg:table-column" />
              <col className="w-[120px] hidden lg:table-column" />
              <col className="w-[260px]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-surface-2 text-[10px] uppercase tracking-wider text-muted">
              <tr>
                <th className={cn(TH, "sticky left-0 bg-surface-2")}>Dòng</th>
                <th className={cn(TH, "sticky left-14 bg-surface-2")}>Kết quả</th>
                <th className={cn(TH, "lg:sticky lg:left-[168px] bg-surface-2")}>Tiêu đề</th>
                <th className={TH}>Loại</th>
                <th className={TH}>Trạng thái</th>
                <th className={TH}>Ưu tiên</th>
                <th className={TH}>Người TH</th>
                <th className={TH}>Sprint</th>
                <th className={TH}>Hạn chót</th>
                <th className={cn(TH, "hidden lg:table-cell")}>SP</th>
                <th className={cn(TH, "hidden lg:table-cell")}>Nhãn</th>
                <th className={TH}>Lý do</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(visible as ImportApiResponse["tasks"]).map((r) => {
                const key = `t${r.row}`;
                const d = r.display;
                const lv = (f: string) => fieldLevel(r.issues, f);
                return (
                  <tr
                    key={key}
                    className={cn(r.result === "ERROR" && "bg-kz-orange/5", r.result === "DUP" && "text-muted")}
                  >
                    <td className="px-2 py-2 align-top font-mono text-muted sticky left-0 z-[1] bg-surface">{r.row}</td>
                    <td className="px-2 py-2 align-top sticky left-14 z-[1] bg-surface">
                      <ResultPill row={r} />
                    </td>
                    <Cell value={d.title} level={lv("title")} className={STICKY_NAME} />
                    <Cell value={d.type} level={lv("type")} isDefault={d.typeDefault} />
                    <Cell value={d.status} level={lv("status")} isDefault={d.statusDefault} />
                    <Cell value={d.priority} level={lv("priority")} isDefault={d.priorityDefault} />
                    <Cell value={lv("assignee") === "warn" ? "" : d.assignee} level={lv("assignee")} />
                    <Cell value={d.sprint} level={lv("sprint")} />
                    <Cell value={d.dueDate} level={lv("dueDate")} />
                    <Cell value={d.storyPoints} level={lv("storyPoints")} className="hidden lg:table-cell" />
                    <Cell value={d.labels} level={lv("labels")} className="hidden lg:table-cell" />
                    <ReasonCell
                      row={r}
                      projectId={projectId}
                      expanded={expanded.has(key)}
                      onExpand={() => setExpanded((s) => new Set(s).add(key))}
                    />
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[960px] table-fixed text-xs">
            <colgroup>
              <col className="w-14" />
              <col className="w-28" />
              <col className="w-52" />
              <col className="w-56" />
              <col className="w-[100px]" />
              <col className="w-[100px]" />
              <col className="w-[120px]" />
              <col className="w-[260px]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-surface-2 text-[10px] uppercase tracking-wider text-muted">
              <tr>
                <th className={cn(TH, "sticky left-0 bg-surface-2")}>Dòng</th>
                <th className={cn(TH, "sticky left-14 bg-surface-2")}>Kết quả</th>
                <th className={cn(TH, "lg:sticky lg:left-[168px] bg-surface-2")}>Tên sprint</th>
                <th className={TH}>Mục tiêu</th>
                <th className={TH}>Bắt đầu</th>
                <th className={TH}>Kết thúc</th>
                <th className={TH}>Trạng thái</th>
                <th className={TH}>Lý do</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(visible as ImportApiResponse["sprints"]).map((r) => {
                const key = `s${r.row}`;
                const d = r.display;
                const lv = (f: string) => fieldLevel(r.issues, f);
                return (
                  <tr
                    key={key}
                    className={cn(r.result === "ERROR" && "bg-kz-orange/5", r.result === "DUP" && "text-muted")}
                  >
                    <td className="px-2 py-2 align-top font-mono text-muted sticky left-0 z-[1] bg-surface">{r.row}</td>
                    <td className="px-2 py-2 align-top sticky left-14 z-[1] bg-surface">
                      <ResultPill row={r} />
                    </td>
                    <Cell value={d.name} level={lv("name")} className={STICKY_NAME} />
                    <Cell value={d.goal} level={lv("goal")} />
                    <Cell value={d.startDate} level={lv("startDate")} />
                    <Cell value={d.endDate} level={lv("endDate")} />
                    <Cell value={d.status} level={lv("status")} isDefault={d.statusDefault} />
                    <ReasonCell
                      row={r}
                      projectId={projectId}
                      expanded={expanded.has(key)}
                      onExpand={() => setExpanded((s) => new Set(s).add(key))}
                    />
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
