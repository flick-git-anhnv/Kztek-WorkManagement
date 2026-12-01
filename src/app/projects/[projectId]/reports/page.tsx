"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Toast } from "primereact/toast";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell,
} from "recharts";
import {
  TrendingDown,
  Gauge,
  Users,
  Flame,
  UserCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Briefcase,
  Layers,
  Loader2,
  FileSpreadsheet,
  PlusCircle,
  ListTodo,
  Activity,
  ChevronRight,
  Inbox,
} from "lucide-react";
import { Avatar, AvatarFallback, initials } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ReportFilters } from "@/components/reports/report-filters";
import { MetricDetailDialog, type DetailTarget } from "@/components/reports/metric-detail-dialog";
import { exportReportExcel } from "@/components/reports/export-excel";
import {
  EDGE_COLOR,
  FOCUS_RING,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  STATUS_COLORS,
  buildQuery,
  type DetailResponse,
  type FilterDraft,
  type MetricKey,
  type ReportData,
} from "@/components/reports/types";

const tooltipStyle = {
  backgroundColor: "#251C53",
  border: "1px solid #4A3F8C",
  borderRadius: 10,
  fontSize: 12,
  color: "#FFFFFF",
  boxShadow: "0 10px 25px -5px rgba(37, 28, 83, 0.5)",
};
const axisTick = { fontSize: 10, fill: "var(--muted)" };
const gridStroke = "#CBCBCB";

// Khối trống thống nhất cho biểu đồ không có dữ liệu
function ChartEmpty({ height, text = "Không có dữ liệu trong kỳ" }: { height: number; text?: string }) {
  return (
    <div style={{ height }} className="flex items-center justify-center text-xs text-muted">
      {text}
    </div>
  );
}

// Chờ người dùng ngừng thao tác `ms` mili giây rồi mới áp dụng bộ lọc (tránh gọi API liên tục)
function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

export default function ReportsPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId;
  const toast = useRef<Toast>(null);

  const [activeTab, setActiveTab] = useState<"overview" | "accounts">("accounts");
  const [selectedUserId, setSelectedUserId] = useState<string>("ALL");

  // Bộ lọc người dùng chỉnh; `committed` là bản đã debounce 300ms dùng để gọi API
  const [draft, setDraft] = useState<FilterDraft>(() => ({ projectIds: [projectId], teamIds: [], userIds: [], from: "", to: "" }));
  const committed = useDebounced(draft, 300);
  const qs = buildQuery(committed);

  const [state, setState] = useState<{ data: ReportData | null; key: string | null; error: string | null }>({
    data: null,
    key: null,
    error: null,
  });
  const [tick, setTick] = useState(0);
  const reqKey = `${qs}|${tick}`;

  useEffect(() => {
    if (!projectId) return;
    const ctrl = new AbortController();
    fetch(`/api/projects/${projectId}/reports?${qs}`, { signal: ctrl.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? "Không tải được báo cáo");
        setState({ data: body as ReportData, key: reqKey, error: null });
        // Áp dụng bộ lọc mới: người đang chọn không còn trong kết quả -> đặt lại "Tất cả"
        const reports = (body as ReportData).accountReports ?? [];
        setSelectedUserId((prev) => (prev === "ALL" || reports.some((r) => r.userId === prev) ? prev : "ALL"));
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        setState((prev) => ({ ...prev, key: reqKey, error: err instanceof Error ? err.message : "Lỗi kết nối máy chủ" }));
      });
    return () => ctrl.abort();
  }, [projectId, qs, reqKey]);

  const data = state.data;
  const fetching = state.key !== reqKey;

  // Modal chi tiết chỉ số
  const [detail, setDetail] = useState<DetailTarget | null>(null);
  const openDetail = (metric: MetricKey, title: string, user?: { id: string; name: string }) =>
    setDetail({ metric, title, userId: user?.id, userName: user?.name });
  const detailQuery = (userId?: string) => buildQuery(userId ? { ...committed, userIds: [userId] } : committed);

  // Xuất Excel
  const [exporting, setExporting] = useState(false);
  const handleExport = async () => {
    if (!data || exporting) return;
    setExporting(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/reports?${qs}&detail=all`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Không lấy được dữ liệu chi tiết");
      const all = body as DetailResponse;
      const fileName = await exportReportExcel({
        data,
        tasks: all.tasks,
        truncated: all.truncated,
        total: all.total,
        from: data.filters.from.slice(0, 10),
        to: data.filters.to.slice(0, 10),
      });
      toast.current?.show({ severity: "success", summary: "Thành công", detail: `Đã xuất ${fileName}` });
    } catch (err) {
      toast.current?.show({
        severity: "error",
        summary: "Lỗi",
        detail: err instanceof Error ? err.message : "Không xuất được file Excel",
      });
    } finally {
      setExporting(false);
    }
  };

  const resetFilters = () => {
    setDraft({ projectIds: [projectId], teamIds: [], userIds: [], from: "", to: "" });
    setSelectedUserId("ALL");
  };

  if (!data) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-muted">
        {state.error ? (
          <div role="alert" className="flex flex-col items-center gap-3">
            <AlertTriangle className="h-8 w-8 text-accent" aria-hidden />
            <span className="font-semibold text-foreground">{state.error}</span>
            <Button size="sm" onClick={() => setTick((t) => t + 1)}>
              Thử lại
            </Button>
          </div>
        ) : (
          <span role="status" className="flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Đang tải báo cáo...
          </span>
        )}
      </div>
    );
  }

  const m = data.metrics;
  const completionRate = data.summary.total > 0 ? Math.round((data.summary.done / data.summary.total) * 100) : 0;
  // Người đang chọn không còn trong danh sách (do đổi bộ lọc) -> coi như "Tất cả"
  const selectedMemberReport =
    selectedUserId === "ALL" ? null : data.accountReports.find((r) => r.userId === selectedUserId) ?? null;
  const effectiveUserId = selectedMemberReport ? selectedUserId : "ALL";
  const selectedUser = selectedMemberReport ? { id: selectedMemberReport.userId, name: selectedMemberReport.name } : undefined;

  // Thẻ chỉ số: bấm để mở danh sách task chi tiết
  const cards: { key: MetricKey; label: string; value: number; sub: string; icon: typeof Clock; tone: "navy" | "accent" }[] = [
    { key: "completed", label: "Hoàn thành trong kỳ", value: m.completed.count, sub: `${m.completed.points} pts`, icon: CheckCircle2, tone: "navy" },
    { key: "created", label: "Tạo trong kỳ", value: m.created.count, sub: `${m.created.points} pts`, icon: PlusCircle, tone: "navy" },
    { key: "overdue", label: "Quá hạn", value: m.overdue.count, sub: `${m.overdue.points} pts`, icon: AlertTriangle, tone: "accent" },
    { key: "inProgress", label: "Đang làm", value: m.inProgress.count, sub: `${m.inProgress.points} pts`, icon: Activity, tone: "navy" },
    { key: "todo", label: "Chờ làm", value: m.todo.count, sub: `${m.todo.points} pts`, icon: ListTodo, tone: "navy" },
    { key: "open", label: "Points còn lại", value: m.open.points, sub: `${m.open.count} việc chưa xong`, icon: Briefcase, tone: "navy" },
  ];

  const tabBtn = (active: boolean) =>
    `flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-all duration-200 active:scale-95 cursor-pointer ${FOCUS_RING} ${
      active ? "bg-accent text-white shadow-sm font-semibold" : "text-muted hover:text-foreground hover:bg-surface-2"
    }`;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <Toast ref={toast} position="top-right" />

      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row min-h-14 shrink-0 sm:items-center justify-between border-b border-line px-3 sm:px-4 py-2 sm:py-0 gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-sm font-bold">Báo cáo & Thống kê</h1>
          <div role="tablist" aria-label="Loại báo cáo" className="flex items-center rounded-lg bg-surface p-1 border border-line overflow-x-auto no-scrollbar">
            <button
              type="button"
              role="tab"
              id="tab-accounts"
              aria-selected={activeTab === "accounts"}
              aria-controls="panel-accounts"
              onClick={() => setActiveTab("accounts")}
              className={tabBtn(activeTab === "accounts")}
            >
              <UserCheck className="h-3.5 w-3.5" />
              Báo cáo theo tài khoản
            </button>
            <button
              type="button"
              role="tab"
              id="tab-overview"
              aria-selected={activeTab === "overview"}
              aria-controls="panel-overview"
              onClick={() => setActiveTab("overview")}
              className={tabBtn(activeTab === "overview")}
            >
              <TrendingDown className="h-3.5 w-3.5" />
              Tổng quan & Sprint
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {data.summary.overdue > 0 && (
            <button
              type="button"
              onClick={() => openDetail("overdue", "Task quá hạn")}
              className={`flex cursor-pointer items-center gap-1.5 rounded-full bg-accent-subtle border border-accent/30 px-3 py-1 text-xs font-semibold text-foreground ${FOCUS_RING}`}
            >
              <AlertTriangle className="h-3.5 w-3.5 text-accent" aria-hidden />
              {data.summary.overdue} việc quá hạn
            </button>
          )}
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting || fetching}
            aria-busy={exporting}
            title={fetching && !exporting ? "Đang cập nhật báo cáo, vui lòng đợi" : undefined}
            className={`flex h-9 min-w-[7.5rem] items-center justify-center gap-1.5 rounded-lg bg-[#217346] px-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#1a5c38] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-offset-2 ${FOCUS_RING} focus-visible:ring-[#217346]`}
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileSpreadsheet className="h-4 w-4" aria-hidden />}
            {exporting ? "Đang xuất…" : "Xuất Excel"}
          </button>
        </div>
      </div>

      {/* Thanh tiến trình mảnh khi đang tải lại */}
      <div className="h-0.5 shrink-0" aria-hidden={!fetching}>
        {fetching && (
          <>
            <div className="h-full w-full animate-pulse bg-accent" />
            <span role="status" className="sr-only">
              Đang cập nhật báo cáo...
            </span>
          </>
        )}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-4">
        {state.error && (
          <div role="alert" className="flex items-center justify-between gap-2 rounded-lg border border-accent/40 bg-accent-subtle px-3 py-2 text-xs font-semibold text-foreground">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
              {state.error}
            </span>
            <button type="button" onClick={() => setTick((t) => t + 1)} className={`cursor-pointer rounded font-semibold underline ${FOCUS_RING}`}>
              Thử lại
            </button>
          </div>
        )}

        <ReportFilters data={data} draft={draft} onChange={setDraft} onReset={resetFilters} fetching={fetching} />

        {/* Thẻ chỉ số (bấm để xem chi tiết) */}
        <div className={`grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6 transition-opacity ${fetching ? "opacity-60" : ""}`}>
          {cards.map((c) => {
            const Icon = c.icon;
            const hot = c.tone === "accent" && c.value > 0;
            return (
              <button
                type="button"
                key={c.key}
                onClick={() => openDetail(c.key, c.label)}
                aria-label={`${c.label}: ${c.value}, ${c.sub}. Xem chi tiết`}
                className={`cursor-pointer rounded-xl border p-3 text-left transition-colors hover:border-accent ${FOCUS_RING} ${
                  hot ? "border-accent/40 bg-accent-subtle" : "border-line bg-surface"
                }`}
              >
                <div className="flex items-center justify-between text-xs text-muted">
                  <span className="truncate">{c.label}</span>
                  <Icon className={`h-4 w-4 shrink-0 ${c.tone === "accent" ? "text-accent" : "text-muted-light"}`} aria-hidden />
                </div>
                <div className={`mt-1 text-xl font-bold sm:text-2xl ${c.tone === "accent" ? "text-accent" : "text-foreground"}`}>{c.value}</div>
                <div className="flex items-center justify-between text-[11px] text-muted">
                  <span>{c.sub}</span>
                  <span className="flex items-center text-muted-light">
                    Xem chi tiết
                    <ChevronRight className="h-3 w-3" aria-hidden />
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* ================= TAB 1: BÁO CÁO THEO TÀI KHOẢN ================= */}
        {/* Không có task nào trong phạm vi lọc */}
        {data.summary.total === 0 && (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-surface px-4 py-12 text-center">
            <Inbox className="h-8 w-8 text-muted-light" aria-hidden />
            <p className="text-sm font-semibold text-foreground">Không có công việc nào trong phạm vi lọc</p>
            <p className="text-xs text-muted">Thử mở rộng kỳ báo cáo hoặc bỏ bớt bộ lọc nhóm / thành viên.</p>
            <Button size="sm" variant="outline" onClick={resetFilters}>
              Đặt lại bộ lọc
            </Button>
          </div>
        )}

        {data.summary.total > 0 && activeTab === "accounts" && (
          <div key="accounts" id="panel-accounts" role="tabpanel" aria-labelledby="tab-accounts" className="space-y-4 animate-tab-fade">
            {/* Member Selector Bar */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-muted">Chọn nhân sự:</span>
                <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                  <button
                    type="button"
                    aria-pressed={effectiveUserId === "ALL"}
                    onClick={() => setSelectedUserId("ALL")}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${FOCUS_RING} ${
                      effectiveUserId === "ALL" ? "bg-accent text-white" : "bg-surface-2 text-muted hover:text-foreground"
                    }`}
                  >
                    Tất cả thành viên ({data.accountReports.length})
                  </button>
                  {data.accountReports.map((member) => (
                    <button
                      type="button"
                      key={member.userId}
                      aria-pressed={effectiveUserId === member.userId}
                      onClick={() => setSelectedUserId(member.userId)}
                      className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${FOCUS_RING} ${
                        effectiveUserId === member.userId ? "bg-accent text-white shadow-sm" : "bg-surface-2 text-muted hover:text-foreground"
                      }`}
                    >
                      <Avatar className="h-4 w-4 text-[9px]">
                        <AvatarFallback color={member.avatarColor}>{initials(member.name)}</AvatarFallback>
                      </Avatar>
                      <span>{member.name}</span>
                      {member.summary.overdueCount > 0 && (
                        <span
                          aria-label={`${member.summary.overdueCount} việc quá hạn`}
                          className="rounded-full bg-accent px-1.5 text-[11px] font-bold text-white ring-1 ring-white/40"
                        >
                          {member.summary.overdueCount}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Individual Member Drilldown */}
            {selectedMemberReport && selectedUser && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <button
                    type="button"
                    onClick={() => openDetail("all", "Tất cả task", selectedUser)}
                    aria-label={`Tỉ lệ hoàn thành ${selectedMemberReport.summary.completionRate}%. Xem chi tiết`}
                    className={`cursor-pointer rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:border-accent sm:p-4 ${FOCUS_RING}`}
                  >
                    <div className="flex items-center justify-between text-xs text-muted">
                      <span>Tỉ lệ hoàn thành</span>
                      <CheckCircle2 className="h-4 w-4 text-muted-light" />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-xl sm:text-2xl font-bold text-foreground">{selectedMemberReport.summary.completionRate}%</span>
                      <span className="text-[11px] sm:text-xs text-muted truncate">
                        ({selectedMemberReport.summary.done}/{selectedMemberReport.summary.totalAssigned} việc)
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => openDetail("completed", "Hoàn thành trong kỳ", selectedUser)}
                    aria-label={`Points bàn giao ${selectedMemberReport.summary.donePoints} trên ${selectedMemberReport.summary.totalPoints}. Xem chi tiết`}
                    className={`cursor-pointer rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:border-accent sm:p-4 ${FOCUS_RING}`}
                  >
                    <div className="flex items-center justify-between text-xs text-muted">
                      <span>Points bàn giao</span>
                      <Briefcase className="h-4 w-4 text-muted-light" />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-xl sm:text-2xl font-bold text-foreground">{selectedMemberReport.summary.donePoints}</span>
                      <span className="text-[11px] sm:text-xs text-muted">/ {selectedMemberReport.summary.totalPoints} pts</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => openDetail("overdue", "Task quá hạn", selectedUser)}
                    aria-label={`Task quá hạn: ${selectedMemberReport.summary.overdueCount}. Xem chi tiết`}
                    className={`cursor-pointer rounded-xl border p-3 text-left transition-colors hover:border-accent sm:p-4 ${FOCUS_RING} ${
                      selectedMemberReport.summary.overdueCount > 0 ? "border-accent/40 bg-accent-subtle" : "border-line bg-surface"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-muted">
                      <span>Task quá hạn</span>
                      <AlertTriangle className={`h-4 w-4 ${selectedMemberReport.summary.overdueCount > 0 ? "text-accent" : "text-muted"}`} />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className={`text-xl sm:text-2xl font-bold ${selectedMemberReport.summary.overdueCount > 0 ? "text-accent" : "text-foreground"}`}>
                        {selectedMemberReport.summary.overdueCount}
                      </span>
                      <span className="text-[11px] sm:text-xs text-muted">nhiệm vụ</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => openDetail("inProgress", "Đang làm", selectedUser)}
                    aria-label={`Đang thực hiện: ${selectedMemberReport.summary.inProgress + selectedMemberReport.summary.inReview} việc. Xem chi tiết`}
                    className={`cursor-pointer rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:border-accent sm:p-4 ${FOCUS_RING}`}
                  >
                    <div className="flex items-center justify-between text-xs text-muted">
                      <span>Đang thực hiện</span>
                      <Clock className="h-4 w-4 text-muted-light" />
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-xl sm:text-2xl font-bold text-foreground">
                        {selectedMemberReport.summary.inProgress + selectedMemberReport.summary.inReview}
                      </span>
                      <span className="text-[11px] sm:text-xs text-muted">({selectedMemberReport.summary.remainingPoints} pts)</span>
                    </div>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Status & Priority Bars */}
                  <div className="rounded-xl border border-line bg-surface p-4 space-y-4">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-2">
                      <Layers className="h-4 w-4 text-muted-light" />
                      Phân bổ công việc của {selectedMemberReport.name}
                    </h2>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted">Trạng thái công việc</span>
                        <span className="font-semibold text-foreground">{selectedMemberReport.summary.totalAssigned} việc</span>
                      </div>
                      <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-full bg-surface-2 p-0.5 ring-1 ring-line">
                        {(
                          [
                            ["DONE", "Hoàn thành", selectedMemberReport.summary.done],
                            ["IN_REVIEW", "Review", selectedMemberReport.summary.inReview],
                            ["IN_PROGRESS", "Đang làm", selectedMemberReport.summary.inProgress],
                            ["TODO", "Chờ làm", selectedMemberReport.summary.todo],
                            ["BACKLOG", "Backlog", selectedMemberReport.summary.backlog],
                          ] as const
                        ).map(
                          ([k, label, n]) =>
                            n > 0 && (
                              <div
                                key={k}
                                className="rounded-full"
                                style={{
                                  width: `${(n / selectedMemberReport.summary.totalAssigned) * 100}%`,
                                  backgroundColor: STATUS_COLORS[k],
                                  boxShadow: `inset 0 0 0 1px ${EDGE_COLOR}`,
                                }}
                                title={`${label}: ${n}`}
                              />
                            )
                        )}
                      </div>
                      <div className="flex flex-wrap gap-3 text-[11px] pt-1 text-muted">
                        {(
                          [
                            ["DONE", "Hoàn thành", selectedMemberReport.summary.done],
                            ["IN_REVIEW", "Review", selectedMemberReport.summary.inReview],
                            ["IN_PROGRESS", "Đang làm", selectedMemberReport.summary.inProgress],
                            ["TODO", "Chờ làm", selectedMemberReport.summary.todo],
                            ["BACKLOG", "Backlog", selectedMemberReport.summary.backlog],
                          ] as const
                        ).map(([k, label, n]) => (
                          <span key={k} className="flex items-center gap-1">
                            {k === "DONE" ? (
                              <CheckCircle2 className="h-3 w-3 text-muted-light" aria-hidden />
                            ) : null}
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: STATUS_COLORS[k], boxShadow: `0 0 0 1px ${EDGE_COLOR}` }}
                            />
                            {label}: {n}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-line">
                      <span className="text-xs text-muted">Mức độ ưu tiên</span>
                      <div className="grid grid-cols-4 gap-2 pt-1">
                        {(["URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => (
                          <div key={p} className="rounded-lg border border-line bg-surface-2/60 p-2 text-center">
                            <div className="flex items-center justify-center gap-1 text-[11px] font-medium text-muted">
                              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PRIORITY_COLORS[p] }} />
                              {PRIORITY_LABELS[p]}
                            </div>
                            <div className="text-lg font-bold text-foreground">{selectedMemberReport.priorityBreakdown[p]}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Overdue Tasks */}
                  <div className="rounded-xl border border-line bg-surface p-4 space-y-3">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 text-accent" />
                        Danh sách cần xử lý gấp
                      </span>
                      {selectedMemberReport.overdueTasks.length > 0 && (
                        <span className="text-xs text-foreground font-bold">{selectedMemberReport.overdueTasks.length} việc quá hạn</span>
                      )}
                    </h2>

                    {selectedMemberReport.overdueTasks.length > 0 ? (
                      <div className="space-y-2 max-h-56 overflow-y-auto">
                        {selectedMemberReport.overdueTasks.map((t) => (
                          <div key={t.id} className="flex items-center justify-between rounded-lg border border-accent/40 bg-accent-subtle p-2.5 text-xs">
                            <div className="min-w-0 flex-1 pr-2">
                              <div className="font-medium text-foreground truncate">
                                #{t.number} - {t.title}
                              </div>
                              <div className="text-[11px] font-semibold text-foreground flex items-center gap-1.5 mt-0.5">
                                <Clock className="h-3 w-3 text-accent" aria-hidden />
                                Hạn chót: {t.dueDate?.slice(0, 10)} (Đã quá hạn)
                              </div>
                            </div>
                            <span
                              className="shrink-0 rounded px-2 py-0.5 text-[11px] font-bold"
                              style={{
                                backgroundColor: PRIORITY_COLORS[t.priority] ?? "#CBCBCB",
                                color: t.priority === "URGENT" || t.priority === "MEDIUM" ? "#FFFFFF" : "#251C53",
                              }}
                            >
                              {PRIORITY_LABELS[t.priority] ?? t.priority}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-line text-xs text-muted">
                        Không có công việc nào bị quá hạn.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Ma trận năng suất */}
            <div className="rounded-xl border border-line bg-surface overflow-hidden">
              <div className="flex items-center justify-between border-b border-line px-4 py-3 bg-surface-2/30">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-muted-light" />
                  <h2 className="text-sm font-semibold text-foreground">Ma trận so sánh năng suất nhân sự</h2>
                </div>
                <span className="text-xs text-muted">{data.accountReports.length} thành viên</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-line bg-surface-2/50 text-muted uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="sticky left-0 z-10 bg-surface-2 px-4 py-3 sm:static sm:bg-transparent">Thành viên</th>
                      <th className="px-3 py-3">Nhóm</th>
                      <th className="px-3 py-3">Vai trò</th>
                      <th className="px-3 py-3 text-right">Tổng việc</th>
                      <th className="px-3 py-3 text-right">Tạo trong kỳ</th>
                      <th className="px-3 py-3 text-right">Xong trong kỳ</th>
                      <th className="px-3 py-3 text-right">Đang làm</th>
                      <th className="px-3 py-3 text-right">Quá hạn</th>
                      <th className="px-3 py-3 text-right">Points (Xong/Tổng)</th>
                      <th className="px-4 py-3 text-right">Tỉ lệ hoàn thành</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.accountReports.length === 0 && (
                      <tr>
                        <td colSpan={10} className="px-4 py-8 text-center text-muted">
                          Không có thành viên nào trong phạm vi lọc
                        </td>
                      </tr>
                    )}
                    {data.accountReports.map((r) => {
                      const isSelected = effectiveUserId === r.userId;
                      const user = { id: r.userId, name: r.name };
                      // Ô số liệu bấm được -> mở modal task của riêng thành viên đó
                      const cell = (metric: MetricKey, title: string, value: number, cls = "") => (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetail(metric, title, user);
                          }}
                          disabled={value === 0}
                          aria-label={`${title} của ${r.name}: ${value}`}
                          className={`rounded px-1.5 py-0.5 font-mono font-semibold transition-colors enabled:cursor-pointer enabled:hover:bg-accent-subtle enabled:hover:text-accent disabled:cursor-default ${FOCUS_RING} ${cls}`}
                        >
                          {value}
                        </button>
                      );
                      return (
                        <tr
                          key={r.userId}
                          onClick={() => setSelectedUserId(r.userId)}
                          aria-selected={isSelected}
                          className={`hover:bg-surface-2/60 cursor-pointer transition-colors ${isSelected ? "bg-accent/10" : ""}`}
                        >
                          <td
                            className={`sticky left-0 z-[1] border-l-2 bg-surface px-4 py-3 font-medium text-foreground sm:static sm:bg-transparent ${
                              isSelected ? "border-accent" : "border-transparent"
                            }`}
                          >
                            <button
                              type="button"
                              aria-pressed={isSelected}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedUserId(r.userId);
                              }}
                              className={`flex cursor-pointer items-center gap-2.5 rounded text-left ${FOCUS_RING}`}
                            >
                              <Avatar className="h-7 w-7 text-xs">
                                <AvatarFallback color={r.avatarColor}>{initials(r.name)}</AvatarFallback>
                              </Avatar>
                              <div>
                                <div className="font-semibold text-foreground">{r.name}</div>
                                <div className="text-[11px] text-muted">{r.email}</div>
                              </div>
                            </button>
                          </td>
                          <td className="px-3 py-3 text-muted">{r.team?.name ?? "—"}</td>
                          <td className="px-3 py-3">
                            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-muted">{r.role}</span>
                          </td>
                          <td className="px-3 py-3 text-right">{cell("all", "Tất cả task", r.summary.totalAssigned, "text-foreground")}</td>
                          <td className="px-3 py-3 text-right">{cell("created", "Tạo trong kỳ", r.period.created, "text-foreground")}</td>
                          <td className="px-3 py-3 text-right">{cell("completed", "Hoàn thành trong kỳ", r.period.completed, "text-foreground")}</td>
                          <td className="px-3 py-3 text-right">{cell("inProgress", "Đang làm", r.summary.inProgress, "text-foreground")}</td>
                          <td className="px-3 py-3 text-right">
                            {r.summary.overdueCount > 0 ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openDetail("overdue", "Task quá hạn", user);
                                }}
                                aria-label={`Task quá hạn của ${r.name}: ${r.summary.overdueCount}`}
                                className={`inline-flex cursor-pointer items-center gap-1 rounded-full bg-accent-subtle px-2 py-0.5 text-xs font-bold text-foreground hover:bg-accent hover:text-white ${FOCUS_RING}`}
                              >
                                <AlertTriangle className="h-3 w-3 text-accent" aria-hidden />
                                {r.summary.overdueCount}
                              </button>
                            ) : (
                              <span className="text-muted font-mono">0</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right text-foreground font-semibold font-mono">
                            {r.summary.donePoints} / {r.summary.totalPoints}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <div className="w-16 h-2 rounded-full bg-surface-2 overflow-hidden ring-1 ring-line">
                                <div
                                  className="h-full rounded-full"
                                  style={{ width: `${r.summary.completionRate}%`, backgroundColor: "#4A3F8C", boxShadow: `inset 0 0 0 1px ${EDGE_COLOR}` }}
                                />
                              </div>
                              <span className="font-bold text-foreground text-xs w-10 text-right font-mono">{r.summary.completionRate}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 2: TỔNG QUAN & SPRINT ================= */}
        {data.summary.total > 0 && activeTab === "overview" && (
          <div key="overview" id="panel-overview" role="tabpanel" aria-labelledby="tab-overview" className="space-y-4 animate-tab-fade">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => openDetail("all", "Tất cả task trong phạm vi")}
                aria-label={`Tổng số công việc: ${data.summary.total}. Xem chi tiết`}
                className={`cursor-pointer rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:border-accent sm:p-4 ${FOCUS_RING}`}
              >
                <div className="text-xs text-muted">Tổng số công việc</div>
                <div className="mt-1 text-xl sm:text-2xl font-bold">{data.summary.total}</div>
              </button>
              <div className="rounded-xl border border-line bg-surface p-3 sm:p-4">
                <div className="text-xs text-muted">Đã hoàn thành (toàn phạm vi)</div>
                <div className="mt-1 text-xl sm:text-2xl font-bold text-foreground">
                  {data.summary.done}
                  <span className="ml-1.5 text-xs sm:text-sm font-medium text-muted">({completionRate}%)</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openDetail("inReview", "Đang review")}
                aria-label={`Đang review: ${data.summary.inReview}. Xem chi tiết`}
                className={`cursor-pointer rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:border-accent sm:p-4 ${FOCUS_RING}`}
              >
                <div className="text-xs text-muted">Đang review</div>
                <div className="mt-1 text-xl sm:text-2xl font-bold text-foreground">{data.summary.inReview}</div>
              </button>
              <button
                type="button"
                onClick={() => openDetail("backlog", "Backlog")}
                aria-label={`Backlog: ${data.summary.backlog}. Xem chi tiết`}
                className={`cursor-pointer rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:border-accent sm:p-4 ${FOCUS_RING}`}
              >
                <div className="text-xs text-muted">Backlog</div>
                <div className="mt-1 text-xl sm:text-2xl font-bold text-foreground">{data.summary.backlog}</div>
              </button>
            </div>

            {/* Xu hướng theo kỳ */}
            <div className="rounded-xl border border-line bg-surface p-4">
              <div className="mb-3 flex items-center gap-2">
                <Activity className="h-4 w-4 text-muted-light" />
                <h2 className="text-sm font-semibold">Tạo / hoàn thành theo ngày trong kỳ</h2>
              </div>
              {data.timeline.some((d) => d.created > 0 || d.completed > 0) ? (
                <div role="img" aria-label="Biểu đồ đường số task tạo mới (nét đứt) và hoàn thành (nét liền) theo ngày trong kỳ">
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart data={data.timeline}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} strokeOpacity={0.35} />
                      <XAxis dataKey="date" tick={axisTick} tickFormatter={(d: string) => d.slice(5)} minTickGap={16} />
                      <YAxis tick={axisTick} allowDecimals={false} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line type="monotone" dataKey="created" name="Tạo mới" stroke="#B8B3D6" strokeWidth={2} strokeDasharray="6 4" dot={false} />
                      <Line type="monotone" dataKey="completed" name="Hoàn thành" stroke="#F05922" strokeWidth={2.5} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <ChartEmpty height={220} />
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Burndown */}
              <div className="rounded-xl border border-line bg-surface p-4">
                <div className="mb-3 flex items-center gap-2">
                  <TrendingDown className="h-4 w-4 text-muted-light" />
                  <h2 className="text-sm font-semibold">Biểu đồ Burndown</h2>
                  {data.burndownSprint && <span className="text-xs text-muted">— {data.burndownSprint.name}</span>}
                </div>
                {data.burndown.length > 0 ? (
                  <div role="img" aria-label="Biểu đồ Burndown: đường lý tưởng (nét đứt) và thực tế (nét liền)">
                    <ResponsiveContainer width="100%" height={240}>
                      <LineChart data={data.burndown}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} strokeOpacity={0.35} />
                        <XAxis dataKey="date" tick={axisTick} tickFormatter={(d: string) => d.slice(5)} />
                        <YAxis tick={axisTick} />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Line type="monotone" dataKey="ideal" name="Lý tưởng" stroke="#B8B3D6" strokeDasharray="6 4" dot={false} strokeWidth={1.5} />
                        <Line type="monotone" dataKey="actual" name="Thực tế" stroke="#F05922" strokeWidth={2.5} dot={{ r: 3, fill: "#F05922" }} connectNulls={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="flex h-60 items-center justify-center text-xs text-muted">Chưa có sprint nào có ngày bắt đầu/kết thúc</div>
                )}
              </div>

              {/* Velocity */}
              <div className="rounded-xl border border-line bg-surface p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Gauge className="h-4 w-4 text-muted-light" />
                  <h2 className="text-sm font-semibold">Tốc độ (Velocity) qua các sprint</h2>
                </div>
                {data.velocity.length > 0 ? (
                  <div role="img" aria-label="Biểu đồ cột Velocity: points cam kết và hoàn thành qua các sprint">
                    <ResponsiveContainer width="100%" height={240}>
                      <BarChart data={data.velocity}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} strokeOpacity={0.35} />
                        <XAxis dataKey="name" tick={axisTick} tickFormatter={(n: string) => n.replace("Sprint ", "S")} />
                        <YAxis tick={axisTick} />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="committed" name="Cam kết" fill="#B8B3D6" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="completed" name="Hoàn thành" fill="#4A3F8C" stroke={EDGE_COLOR} strokeWidth={1} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="flex h-60 items-center justify-center text-xs text-muted">Chưa có dữ liệu sprint</div>
                )}
              </div>

              {/* Workload */}
              <div className="rounded-xl border border-line bg-surface p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Users className="h-4 w-4 text-muted-light" />
                  <h2 className="text-sm font-semibold">Khối lượng việc theo thành viên</h2>
                </div>
                <div className="space-y-3">
                  {data.workload.map((w) => {
                    const maxPoints = Math.max(...data.workload.map((x) => x.points), 1);
                    const overloaded = w.points > maxPoints * 0.6 && w.taskCount > 4;
                    return (
                      <div key={w.userId} className="flex items-center gap-3">
                        <Avatar>
                          <AvatarFallback color={w.avatarColor}>{initials(w.name)}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex items-center justify-between text-xs">
                            <span className="font-medium">
                              {w.name}
                              {w.urgent > 0 && (
                                <span className="ml-1.5 inline-flex items-center gap-0.5 font-semibold text-foreground" aria-label={`${w.urgent} việc khẩn cấp`}>
                                  <Flame className="h-3 w-3 text-accent" aria-hidden />
                                  {w.urgent}
                                </span>
                              )}
                            </span>
                            <span className="text-muted">
                              {w.taskCount} việc • {w.points} pts
                              {overloaded && <span className="ml-1.5 font-semibold text-foreground">quá tải</span>}
                            </span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${(w.points / maxPoints) * 100}%`,
                                backgroundColor: overloaded ? "#F05922" : "#4A3F8C",
                                boxShadow: `inset 0 0 0 1px ${EDGE_COLOR}`,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {data.workload.length === 0 && <p className="text-xs text-muted">Chưa có thành viên</p>}
                </div>
              </div>

              {/* Priority distribution */}
              <div className="rounded-xl border border-line bg-surface p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Flame className="h-4 w-4 text-muted-light" />
                  <h2 className="text-sm font-semibold">Công việc theo độ ưu tiên</h2>
                </div>
                {data.priorityDist.some((p) => p.count > 0) ? (
                  <div role="img" aria-label="Biểu đồ cột số task theo độ ưu tiên">
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={data.priorityDist} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} strokeOpacity={0.35} />
                        <XAxis type="number" tick={axisTick} allowDecimals={false} />
                        <YAxis type="category" dataKey="priority" tick={axisTick} width={70} tickFormatter={(p: string) => PRIORITY_LABELS[p] ?? p} />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Bar dataKey="count" name="Số task" radius={[0, 4, 4, 0]}>
                          {data.priorityDist.map((entry) => (
                            <Cell key={entry.priority} fill={PRIORITY_COLORS[entry.priority]} stroke={EDGE_COLOR} strokeWidth={1} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <ChartEmpty height={200} />
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <MetricDetailDialog projectId={projectId} target={detail} queryBase={detailQuery} onClose={() => setDetail(null)} />
    </div>
  );
}
