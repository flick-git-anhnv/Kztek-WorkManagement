"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { boardHref } from "@/lib/board-link";
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, CheckCircle2, Clock, Loader2, Search } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  COLOR_TEXT,
  DETAIL_LIMIT,
  EDGE_COLOR,
  FOCUS_RING,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  STATUS_COLORS,
  STATUS_LABELS,
  fmtDate,
  type TaskDetail,
} from "./types";

type SortKey = "code" | "title" | "project" | "status" | "priority" | "assignee" | "team" | "sprint" | "points" | "createdAt" | "dueDate" | "completedAt";

const PRIORITY_ORDER: Record<string, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const STATUS_ORDER: Record<string, number> = { BACKLOG: 0, TODO: 1, IN_PROGRESS: 2, IN_REVIEW: 3, DONE: 4 };

// Giá trị null (chưa có ngày / points) luôn được xếp cuối, bất kể chiều sắp xếp
function sortValue(t: TaskDetail, k: SortKey): string | number | null {
  switch (k) {
    case "code": return `${t.projectKey}-${String(t.number).padStart(6, "0")}`;
    case "title": return t.title.toLowerCase();
    case "project": return t.projectName.toLowerCase();
    case "status": return STATUS_ORDER[t.status] ?? 9;
    case "priority": return PRIORITY_ORDER[t.priority] ?? 9;
    case "assignee": return t.assignee?.name.toLowerCase() ?? "";
    case "team": return t.team?.name.toLowerCase() ?? "";
    case "sprint": return t.sprint?.name.toLowerCase() ?? "";
    case "points": return t.storyPoints ?? null;
    case "createdAt": return t.createdAt ? new Date(t.createdAt).getTime() : null;
    case "dueDate": return t.dueDate ? new Date(t.dueDate).getTime() : null;
    case "completedAt": return t.completedAt ? new Date(t.completedAt).getTime() : null;
  }
}

export function Pill({ color, children }: { color: string; children: React.ReactNode }) {
  // Navy đậm (DONE) / Navy nhạt (IN_REVIEW, MEDIUM) chìm trên nền tối -> thêm viền sáng; icon chỉ cho DONE
  const dark = color === "#251C53" || color === "#4A3F8C";
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold"
      style={{ backgroundColor: color, color: COLOR_TEXT[color] ?? "#251C53", boxShadow: dark ? `inset 0 0 0 1px ${EDGE_COLOR}` : undefined }}
    >
      {color === "#251C53" && <CheckCircle2 className="h-3 w-3" aria-hidden />}
      {children}
    </span>
  );
}

const COLUMNS: { key: SortKey; label: string; align?: "right" }[] = [
  { key: "code", label: "Mã" },
  { key: "title", label: "Tiêu đề" },
  { key: "project", label: "Dự án" },
  { key: "status", label: "Trạng thái" },
  { key: "priority", label: "Ưu tiên" },
  { key: "assignee", label: "Người nhận" },
  { key: "team", label: "Nhóm" },
  { key: "sprint", label: "Sprint" },
  { key: "points", label: "Points", align: "right" },
  { key: "createdAt", label: "Ngày tạo" },
  { key: "dueDate", label: "Hạn" },
  { key: "completedAt", label: "Hoàn thành" },
];

// Nhãn task: chỉ hiện tên (màu nhãn do người dùng tự đặt nên không dùng, tránh lệch bảng màu thương hiệu)
function Labels({ labels }: { labels: TaskDetail["labels"] }) {
  if (!labels?.length) return null;
  return (
    <span className="mt-0.5 flex flex-wrap gap-1">
      {labels.map((l) => (
        <span key={l.name} className="inline-flex items-center rounded-full border border-line px-1.5 py-px text-[10px] text-muted">
          {l.name}
        </span>
      ))}
    </span>
  );
}

// Mã task là liên kết tới task trên bảng Kanban của dự án
function TaskCode({ t }: { t: TaskDetail }) {
  return (
    <Link
      href={boardHref(t.projectId, { taskId: t.id })}
      className={`rounded text-foreground underline-offset-2 hover:text-accent hover:underline ${FOCUS_RING}`}
    >
      {t.code}
    </Link>
  );
}

// Ghi chú đúng hạn / trễ hạn cạnh ngày hoàn thành (chỉ khi API trả onTime)
function OnTimeTag({ t }: { t: TaskDetail }) {
  if (t.onTime == null) return null;
  return (
    <span className={`ml-1 inline-flex items-center gap-0.5 rounded px-1 text-[10px] font-semibold ${t.onTime ? "bg-surface-2 text-foreground" : "bg-accent-subtle text-foreground"}`}>
      {t.onTime ? <CheckCircle2 className="h-2.5 w-2.5" aria-hidden /> : <Clock className="h-2.5 w-2.5 text-accent" aria-hidden />}
      {t.onTime ? "đúng hạn" : "trễ hạn"}
    </span>
  );
}

/**
 * Modal danh sách task chi tiết (tìm kiếm / sắp xếp / phân trang). Thuần hiển thị:
 * bên gọi tự tải dữ liệu và truyền `loading` / `error` / `tasks`. `resetKey` đổi -> xóa tìm kiếm & về trang 1.
 * `tzOffsetMinutes`: hiển thị "Ngày tạo" / "Hoàn thành" theo giờ địa phương (mặc định 0 = UTC, như trang /reports); "Hạn" luôn giữ nguyên (lưu 00:00Z).
 */
export function TaskListDialog({
  visible,
  title,
  subtitle,
  loading,
  error,
  tasks,
  truncated,
  total,
  resetKey,
  tzOffsetMinutes = 0,
  onRetry,
  onClose,
}: {
  visible: boolean;
  title: string;
  subtitle: string;
  loading: boolean;
  error: string | null;
  tasks: TaskDetail[];
  truncated?: boolean;
  total?: number;
  resetKey: string;
  tzOffsetMinutes?: number;
  onRetry: () => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "dueDate", dir: "desc" });
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(0);
  const [lastKey, setLastKey] = useState(resetKey);
  // Đổi chỉ số -> reset tìm kiếm/trang (điều chỉnh state trong render, không cần effect)
  if (lastKey !== resetKey) {
    setLastKey(resetKey);
    setSearch("");
    setPage(0);
  }

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? tasks.filter((t) =>
          [t.code, t.title, t.projectName, t.assignee?.name ?? "", t.team?.name ?? "", t.sprint?.name ?? "", ...(t.labels ?? []).map((l) => l.name)].some((s) =>
            s.toLowerCase().includes(q)
          )
        )
      : tasks;
    return [...filtered].sort((a, b) => {
      const va = sortValue(a, sort.key);
      const vb = sortValue(b, sort.key);
      if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;
      const c = va < vb ? -1 : va > vb ? 1 : 0;
      return sort.dir === "asc" ? c : -c;
    });
  }, [tasks, search, sort]);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = rows.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const toggleSort = (key: SortKey) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
    setPage(0);
  };

  const handleClose = () => {
    setSearch("");
    setPage(0);
    onClose();
  };

  return (
    <Dialog
      visible={visible}
      onHide={handleClose}
      closeOnEscape
      dismissableMask
      draggable={false}
      resizable={false}
      className="w-[96vw] max-w-6xl"
      contentClassName="p-0"
      header={
        <div>
          <div className="text-base font-bold text-foreground">{title}</div>
          <div className="mt-0.5 text-xs font-normal text-muted">{subtitle}</div>
        </div>
      }
    >
      <div className="flex max-h-[75dvh] flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" aria-hidden />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Tìm mã, tiêu đề, người nhận..."
              aria-label="Tìm task theo mã, tiêu đề, người nhận"
              className={`h-8.5 w-full rounded-lg border border-line bg-surface-2 pl-8 pr-2 text-xs text-foreground outline-none focus:border-accent ${FOCUS_RING}`}
            />
          </div>
          {/* Ẩn khi đang tải / lỗi để không hiện "0 kết quả" sai lệch */}
          <span className="text-xs text-muted" aria-live="polite">{loading || error ? "" : `${rows.length} kết quả`}</span>
          {/* Mobile: không có tiêu đề cột để bấm -> chọn tiêu chí sắp xếp + đảo chiều */}
          <div className="flex items-center gap-1.5 md:hidden">
            <select
              value={sort.key}
              onChange={(e) => {
                setSort((s) => ({ ...s, key: e.target.value as SortKey }));
                setPage(0);
              }}
              aria-label="Sắp xếp theo"
              className={`h-8.5 rounded-lg border border-line bg-surface-2 px-2 text-xs text-foreground outline-none focus:border-accent ${FOCUS_RING}`}
            >
              {COLUMNS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setSort((s) => ({ ...s, dir: s.dir === "asc" ? "desc" : "asc" }));
                setPage(0);
              }}
              aria-label={sort.dir === "asc" ? "Đang tăng dần, bấm để đảo chiều" : "Đang giảm dần, bấm để đảo chiều"}
              className={`flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface-2 text-foreground ${FOCUS_RING}`}
            >
              {sort.dir === "asc" ? <ArrowUp className="h-3.5 w-3.5" aria-hidden /> : <ArrowDown className="h-3.5 w-3.5" aria-hidden />}
            </button>
          </div>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(0);
            }}
            aria-label="Số dòng mỗi trang"
            className={`ml-auto h-8.5 rounded-lg border border-line bg-surface-2 px-2 text-xs text-foreground outline-none focus:border-accent ${FOCUS_RING}`}
          >
            {[25, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n} / trang
              </option>
            ))}
          </select>
        </div>

        {truncated && (
          <div role="alert" className="flex items-center gap-2 border-b border-accent/30 bg-accent-subtle px-4 py-2 text-xs font-semibold text-foreground">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
            Chỉ hiển thị {DETAIL_LIMIT.toLocaleString("vi-VN")} task đầu tiên trong tổng số {total}. Hãy thu hẹp bộ lọc để xem đầy đủ.
          </div>
        )}

        <div className="min-h-40 flex-1 overflow-auto">
          {loading ? (
            <div role="status" className="flex h-40 items-center justify-center gap-2 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Đang tải danh sách...
            </div>
          ) : error ? (
            <div role="alert" className="flex h-40 flex-col items-center justify-center gap-3 text-sm">
              <span className="flex items-center gap-1.5 font-semibold text-foreground">
                <AlertTriangle className="h-4 w-4 text-accent" aria-hidden />
                {error}
              </span>
              <Button size="sm" onClick={onRetry}>
                Thử lại
              </Button>
            </div>
          ) : tasks.length === 0 ? (
            <div className="flex h-40 items-center justify-center text-sm text-muted">Không có task nào</div>
          ) : rows.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center gap-3 text-sm text-muted">
              <span>Không tìm thấy task khớp &quot;{search.trim()}&quot;</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setPage(0);
                }}
              >
                Xóa tìm kiếm
              </Button>
            </div>
          ) : (
            <>
              {/* Desktop: bảng */}
              <table className="hidden w-full text-left text-xs md:table">
                <caption className="sr-only">
                  {title}: {rows.length} task, bấm tiêu đề cột để sắp xếp
                </caption>
                <thead className="sticky top-0 z-10 bg-surface-2 text-[10px] uppercase tracking-wider text-muted">
                  <tr>
                    {COLUMNS.map((c) => (
                      <th
                        key={c.key}
                        scope="col"
                        aria-sort={sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                        className={`whitespace-nowrap px-3 py-2.5 ${c.align === "right" ? "text-right" : ""}`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSort(c.key)}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded uppercase hover:text-foreground ${FOCUS_RING}`}
                        >
                          {c.label}
                          {sort.key === c.key ? (
                            sort.dir === "asc" ? <ArrowUp className="h-3 w-3 text-accent" aria-hidden /> : <ArrowDown className="h-3 w-3 text-accent" aria-hidden />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 opacity-40" aria-hidden />
                          )}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {pageRows.map((t) => (
                    <tr key={t.id} className="hover:bg-surface-2/60">
                      <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-mono font-semibold">
                        <TaskCode t={t} />
                      </th>
                      <td className="max-w-72 px-3 py-2 text-foreground">
                        <span className="line-clamp-2">{t.title}</span>
                        <Labels labels={t.labels} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted">{t.projectName}</td>
                      <td className="px-3 py-2"><Pill color={STATUS_COLORS[t.status] ?? "#CBCBCB"}>{STATUS_LABELS[t.status] ?? t.status}</Pill></td>
                      <td className="px-3 py-2"><Pill color={PRIORITY_COLORS[t.priority] ?? "#CBCBCB"}>{PRIORITY_LABELS[t.priority] ?? t.priority}</Pill></td>
                      <td className="whitespace-nowrap px-3 py-2">{t.assignee?.name ?? <span className="text-muted">Chưa gán</span>}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted">{t.team?.name ?? "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted">{t.sprint?.name ?? "—"}</td>
                      <td className="px-3 py-2 text-right font-mono">{t.storyPoints ?? "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted">{fmtDate(t.createdAt, tzOffsetMinutes)}</td>
                      <td className={`whitespace-nowrap px-3 py-2 ${t.isOverdue ? "font-bold text-foreground" : "text-muted"}`}>
                        {t.isOverdue && (
                          <>
                            <AlertTriangle className="mr-1 inline h-3 w-3 text-accent" aria-hidden />
                            <span className="sr-only">Quá hạn: </span>
                          </>
                        )}
                        {fmtDate(t.dueDate) || "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted">
                        {fmtDate(t.completedAt, tzOffsetMinutes) || "—"}
                        <OnTimeTag t={t} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Mobile: danh sách thẻ */}
              <div className="space-y-2 p-3 md:hidden">
                {pageRows.map((t) => (
                  <div key={t.id} className="rounded-lg border border-line bg-surface-2/40 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold"><TaskCode t={t} /></span>
                      <div className="flex flex-wrap gap-1">
                        <Pill color={STATUS_COLORS[t.status] ?? "#CBCBCB"}>{STATUS_LABELS[t.status] ?? t.status}</Pill>
                        <Pill color={PRIORITY_COLORS[t.priority] ?? "#CBCBCB"}>{PRIORITY_LABELS[t.priority] ?? t.priority}</Pill>
                      </div>
                    </div>
                    <div className="mt-1 line-clamp-2 font-medium text-foreground">{t.title}</div>
                    <Labels labels={t.labels} />
                    <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-muted">
                      <span>Dự án: {t.projectName}</span>
                      <span>Người nhận: {t.assignee?.name ?? "Chưa gán"}</span>
                      <span>Nhóm: {t.team?.name ?? "—"}</span>
                      <span>Sprint: {t.sprint?.name ?? "—"}</span>
                      <span>Points: {t.storyPoints ?? "—"}</span>
                      <span>Tạo: {fmtDate(t.createdAt, tzOffsetMinutes)}</span>
                      <span className={t.isOverdue ? "font-bold text-foreground" : ""}>
                        {t.isOverdue && <AlertTriangle className="mr-1 inline h-3 w-3 text-accent" aria-hidden />}
                        Hạn: {fmtDate(t.dueDate) || "—"}
                        {t.isOverdue && <span className="sr-only"> (quá hạn)</span>}
                      </span>
                      <span>
                        Xong: {fmtDate(t.completedAt, tzOffsetMinutes) || "—"}
                        <OnTimeTag t={t} />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {rows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-xs">
            <span className="text-muted">
              {safePage * pageSize + 1}–{Math.min(rows.length, (safePage + 1) * pageSize)} / {rows.length} · Trang {safePage + 1}/{pageCount}
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" aria-label="Trang đầu" disabled={safePage === 0} onClick={() => setPage(0)}>
                Đầu
              </Button>
              <Button size="sm" variant="outline" aria-label="Trang trước" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
                Trước
              </Button>
              <Button size="sm" variant="outline" aria-label="Trang sau" disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)}>
                Sau
              </Button>
              <Button size="sm" variant="outline" aria-label="Trang cuối" disabled={safePage >= pageCount - 1} onClick={() => setPage(pageCount - 1)}>
                Cuối
              </Button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
