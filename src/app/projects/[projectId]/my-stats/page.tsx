"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import {
  AlertTriangle,
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  Clock,
  ChevronRight,
  FileSpreadsheet,
  FolderKanban,
  Inbox,
  Info,
  Layers,
  List,
  Loader2,
  RefreshCw,
  RotateCcw,
  Target,
  TrendingUp,
  Users,
  X,
  Zap,
} from "lucide-react";
import {
  format,
  startOfDay,
  endOfDay,
  subDays,
  subWeeks,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  startOfQuarter,
  parseISO,
} from "date-fns";
import { useTabCache } from "@/lib/tab-cache";
import { useTheme } from "@/lib/theme-context";
import { Tooltip as UiTooltip } from "@/components/ui/tooltip";
import { MultiSelect } from "@/components/reports/report-filters";
import { Pill, TaskListDialog } from "@/components/reports/task-list-dialog";
import { exportStatsExcel } from "@/components/reports/export-stats-excel";
import {
  EDGE_COLOR,
  FOCUS_RING,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  STATUS_COLORS,
  STATUS_LABELS,
  type DetailResponse,
} from "@/components/reports/types";

type TaskItem = {
  id: string;
  number: number;
  title: string;
  status: string;
  priority: string;
  storyPoints: number | null;
  dueDate: string | null;
  project: { id: string; name: string; key: string };
  assignee: { id: string; name: string; avatarColor: string } | null;
};

type TeamOption = {
  id: string;
  name: string;
  code: string;
  color: string;
  members: { id: string; name: string; avatarColor: string; title: string | null }[];
};

type MemberStat = {
  userId: string;
  name: string;
  avatarColor: string;
  title: string | null;
  assigned: number;
  completed: number;
  completedPoints: number;
  inProgress: number;
  open: number;
  overdue: number;
  onTimeRate: number | null;
};

// Mức xem tối đa của người dùng (server ép): self | one_team (khóa 1 nhóm) | multi_team | all
type MaxScope = "self" | "one_team" | "multi_team" | "all";

type MyStats = {
  range: { from: string; to: string; granularity: "day" | "week" };
  scope: "me" | "team" | "all";
  isAdmin?: boolean;
  maxScope: MaxScope;
  lockedTeamId: string | null;
  filters: { scope: string; projectIds: string[]; teamIds: string[]; memberId: string | null };
  allUsers?: { id: string; name: string; avatarColor: string; title: string | null }[];
  team: { id: string; name: string; code: string; color: string } | null;
  selectedTeams: { id: string; name: string }[];
  teams: TeamOption[];
  memberDist: MemberStat[];
  projects: { id: string; name: string; key: string }[];
  summary: {
    assigned: number;
    completed: number;
    completedPoints: number;
    completedWithDue: number;
    completedOnTime: number;
    onTimeRate: number | null;
    inProgress: number;
    open: number;
    overdue: number;
    upcoming: number;
    scopedTotal: number;
  };
  trend: { bucket: string; completed: number; assigned: number; points: number }[];
  statusDist: { status: string; count: number }[];
  priorityDist: { priority: string; count: number }[];
  projectDist: { projectId: string; name: string; key: string; total: number; done: number; open: number }[];
  overdueTasks: TaskItem[];
  upcomingTasks: TaskItem[];
};

// Dữ liệu bộ lọc giữ giữa các lần tải để bộ chọn không nhấp nháy khi đổi phạm vi
type FilterMeta = Pick<MyStats, "teams" | "maxScope" | "lockedTeamId" | "projects" | "allUsers" | "isAdmin">;

type ViewScope = "ME" | "TEAM" | "ALL";

type Preset = "lastWeek" | "thisWeek" | "month" | "quarter" | "custom";

const PRESETS: { id: Preset; label: string }[] = [
  { id: "lastWeek", label: "Tuần trước" },
  { id: "thisWeek", label: "Tuần này" },
  { id: "month", label: "Tháng này" },
  { id: "quarter", label: "Quý này" },
  { id: "custom", label: "Tùy chọn" },
];

// Tooltip / trục / lưới biểu đồ dùng biến theme + bảng màu KZTEK (không dùng màu ngoài thương hiệu)
const tooltipStyle = {
  backgroundColor: "var(--surface)",
  border: `1px solid ${EDGE_COLOR}`,
  borderRadius: 10,
  fontSize: 12,
  color: "var(--foreground)",
  boxShadow: "0 10px 25px -5px rgba(37, 28, 83, 0.35)",
};
const AXIS_TICK = { fontSize: 10, fill: "var(--muted)" };
const GRID_COLOR = "rgba(184, 179, 214, 0.2)";
// userId giả của dòng "Chưa gán / nhân sự đã nghỉ" (API trả về khi xem toàn bộ nhân sự) — không chọn lọc được
const UNASSIGNED_ID = "__unassigned__";

const DATE_INPUT = "yyyy-MM-dd";

const LOCKED_HINT = "Khóa theo quyền: chỉ xem nhóm bạn phụ trách";

// Tính khoảng [from, to] (giờ địa phương) theo preset
function presetRange(preset: Exclude<Preset, "custom">): { from: Date; to: Date } {
  const now = new Date(); // tính lại mỗi lần gọi (mỗi lần Làm mới) để cuối kỳ luôn là endOfDay(hiện tại)
  const to = endOfDay(now);
  switch (preset) {
    // Tuần tính từ thứ Hai đến Chủ nhật
    case "lastWeek": {
      const lastWeek = subWeeks(now, 1);
      return { from: startOfWeek(lastWeek, { weekStartsOn: 1 }), to: endOfWeek(lastWeek, { weekStartsOn: 1 }) };
    }
    case "thisWeek":
      return { from: startOfWeek(now, { weekStartsOn: 1 }), to };
    case "month":
      return { from: startOfMonth(now), to };
    case "quarter":
      return { from: startOfQuarter(now), to };
  }
}

function fmtDue(iso: string | null) {
  return iso ? format(parseISO(iso.slice(0, 10)), "dd/MM/yyyy") : "—";
}

// Đối tượng đang xem chi tiết trong modal: key = tham số detail của API
type DetailTarget = { key: string; title: string };

export default function MyStatsPage() {
  const params = useParams<{ projectId: string }>();
  const currentProjectId = params.projectId;
  const { theme } = useTheme();

  const [preset, setPreset] = useState<Preset>("month");
  const [customFrom, setCustomFrom] = useState(() => format(subDays(new Date(), 29), DATE_INPUT));
  const [customTo, setCustomTo] = useState(() => format(new Date(), DATE_INPUT));
  // Dự án đã chọn: rỗng = tất cả dự án được phép
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [viewScope, setViewScope] = useState<ViewScope>("ME");
  // Nhóm đã chọn (rỗng = tất cả nhóm được phép; server tự khóa nếu chỉ phụ trách 1 nhóm)
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [memberFilter, setMemberFilter] = useState<string>("ALL");
  const [meta, setMeta] = useState<FilterMeta | null>(null);
  const [detailTarget, setDetailTarget] = useState<DetailTarget | null>(null);
  // Điểm trên biểu đồ xu hướng mở danh sách của chuỗi nào
  const [trendPick, setTrendPick] = useState<"completed" | "assigned">("completed");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  // Tên file vừa tải xong (thông báo role=status)
  const [exportDone, setExportDone] = useState<string | null>(null);
  // Tăng mỗi lần Làm mới để kỳ preset tính lại theo thời điểm hiện tại
  const [rangeTick, setRangeTick] = useState(0);
  // Bảng thu gọn thay thế thao tác bấm điểm trên biểu đồ xu hướng (bàn phím / cảm ứng)
  const [trendListOpen, setTrendListOpen] = useState(false);
  // Phút lệch UTC của trình duyệt (VN = 420): gửi lên API và dùng hiển thị ngày tạo/hoàn thành
  const [tzOffset] = useState(() => -new Date().getTimezoneOffset());

  const teams = useMemo(() => meta?.teams ?? [], [meta]);
  const maxScope = meta?.maxScope ?? "self";
  const lockedTeamId = meta?.lockedTeamId ?? null;
  const canTeam = maxScope !== "self";
  const canAll = maxScope === "all";

  // Khoảng thời gian thực tế gửi lên API (ISO, theo giờ địa phương của trình duyệt)
  const range = useMemo(() => {
    if (preset !== "custom") return presetRange(preset);
    if (!customFrom || !customTo || customFrom > customTo) return null;
    return { from: startOfDay(parseISO(customFrom)), to: endOfDay(parseISO(customTo)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rangeTick chỉ để buộc tính lại kỳ preset khi Làm mới
  }, [preset, customFrom, customTo, rangeTick]);

  const apiUrl = useMemo(() => {
    if (!range) return null;
    const qs = new URLSearchParams({
      from: range.from.toISOString(),
      to: range.to.toISOString(),
      // Phút lệch so với UTC (VN = 420) để server gom theo ngày địa phương
      tz: String(tzOffset),
    });
    if (projectIds.length > 0) qs.set("projectIds", projectIds.join(","));
    if (viewScope === "ALL") {
      qs.set("scope", "all");
      if (memberFilter !== "ALL") qs.set("memberId", memberFilter);
    } else if (viewScope === "TEAM") {
      qs.set("scope", "team");
      if (teamIds.length > 0) qs.set("teamIds", teamIds.join(","));
      if (memberFilter !== "ALL") qs.set("memberId", memberFilter);
    }
    return `/api/me/stats?${qs.toString()}`;
  }, [range, tzOffset, projectIds, viewScope, teamIds, memberFilter]);

  // Thành viên chọn được theo phạm vi: nhóm đã chọn (hoặc mọi nhóm được phép) / toàn bộ nhân sự
  const activeTeams = useMemo(
    () => (lockedTeamId ? teams.filter((t) => t.id === lockedTeamId) : teamIds.length ? teams.filter((t) => teamIds.includes(t.id)) : teams),
    [teams, teamIds, lockedTeamId]
  );
  const memberOptions = useMemo(() => {
    if (viewScope === "ALL") return (meta?.allUsers ?? []).map((u) => ({ id: u.id, name: u.name }));
    if (viewScope === "TEAM") {
      const map = new Map(activeTeams.flatMap((t) => t.members).map((m) => [m.id, m.name]));
      return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "vi"));
    }
    return [];
  }, [viewScope, activeTeams, meta]);

  const handleScopeChange = (value: ViewScope) => {
    setViewScope(value);
    setMemberFilter("ALL");
    setTeamIds([]);
  };

  const handleTeamsChange = (ids: string[]) => {
    setTeamIds(ids);
    // Bỏ thành viên đang chọn nếu không còn thuộc các nhóm đã chọn
    const pool = (ids.length ? teams.filter((t) => ids.includes(t.id)) : teams).flatMap((t) => t.members.map((m) => m.id));
    if (memberFilter !== "ALL" && !pool.includes(memberFilter)) setMemberFilter("ALL");
  };

  const fetchStats = useCallback(async (): Promise<MyStats> => {
    if (!apiUrl) throw new Error("Khoảng thời gian không hợp lệ");
    const res = await fetch(apiUrl);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Không tải được thống kê");
    return json;
  }, [apiUrl]);

  const { data, loading, isValidating, error, revalidate } = useTabCache<MyStats>(apiUrl, fetchStats, {
    staleTime: 15000,
  });

  // Cập nhật dữ liệu bộ lọc ngay khi có dữ liệu mới (điều chỉnh state trong render, không cần effect)
  if (data?.teams && data.teams !== meta?.teams) {
    setMeta({
      teams: data.teams,
      maxScope: data.maxScope,
      lockedTeamId: data.lockedTeamId,
      projects: data.projects,
      allUsers: data.allUsers,
      isAdmin: data.isAdmin,
    });
  }

  const isMultiView = data?.scope === "team" || data?.scope === "all";

  // Màu series "được giao": Navy nhạt trên nền sáng, Navy rất nhạt trên nền tối (đủ tương phản)
  const assignedColor = theme === "light" ? "#4A3F8C" : "#B8B3D6";

  const trendData = useMemo(
    () =>
      (data?.trend ?? []).map((r) => ({
        ...r,
        label:
          data?.range.granularity === "week"
            ? `T${format(parseISO(r.bucket), "dd/MM")}`
            : format(parseISO(r.bucket), "dd/MM"),
      })),
    [data]
  );

  const s = data?.summary;

  const openDetail = (key: string, title: string) => setDetailTarget({ key, title });

  // Xuất Excel đúng dữ liệu đang hiển thị: gọi lại API với cùng bộ lọc + detail=export
  // `data` luôn tương ứng với apiUrl hiện tại (hook cache theo URL, đổi bộ lọc -> data = null đến khi tải xong),
  // nên đang tải ngầm vẫn xuất đúng bộ lọc đang hiển thị; chốt URL/data ngay lúc bấm.
  const handleExport = async () => {
    if (!apiUrl || !data || exporting) return;
    setExporting(true);
    setExportError(null);
    setExportDone(null);
    try {
      const res = await fetch(`${apiUrl}&detail=export`);
      const json = (await res.json().catch(() => ({}))) as Partial<DetailResponse> & { error?: string };
      if (!res.ok || !json.tasks) throw new Error(json.error || "Không tải được dữ liệu để xuất");
      const projectNames = data.filters.projectIds.map((id) => data.projects.find((p) => p.id === id)?.name ?? id);
      const memberName =
        data.filters.memberId == null
          ? null
          : (data.scope === "all" ? data.allUsers : data.teams.flatMap((t) => t.members))?.find((m) => m.id === data.filters.memberId)?.name ?? null;
      const fileName = await exportStatsExcel({
        tzOffsetMinutes: tzOffset,
        from: data.range.from,
        to: data.range.to,
        filters: [
          ["Phạm vi", data.scope === "all" ? "Toàn bộ nhân sự" : data.scope === "team" ? "Nhóm" : "Cá nhân (của tôi)"],
          ["Nhóm", data.scope === "team" ? data.selectedTeams.map((t) => t.name).join(", ") || "Tất cả" : "—"],
          ["Thành viên", data.scope === "me" ? "Chính tôi" : memberName ?? "Tất cả thành viên"],
          ["Dự án", projectNames.length ? projectNames.join(", ") : "Tất cả dự án"],
        ],
        summary: data.summary,
        members: data.memberDist,
        tasks: json.tasks,
        truncated: !!json.truncated,
        total: json.total ?? json.tasks.length,
      });
      setExportDone(fileName);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Xuất Excel thất bại");
    } finally {
      setExporting(false);
    }
  };

  // Làm mới: tính lại cuối kỳ preset (endOfDay hiện tại) rồi tải lại; nếu kỳ đổi sang ngày mới thì key đổi và hook tự tải
  const handleRefresh = () => {
    setRangeTick((t) => t + 1);
    revalidate();
  };

  const hasFilters = preset !== "month" || projectIds.length > 0 || viewScope !== "ME" || teamIds.length > 0 || memberFilter !== "ALL";
  const handleReset = () => {
    setPreset("month");
    setProjectIds([]);
    setViewScope("ME");
    setTeamIds([]);
    setMemberFilter("ALL");
  };

  const selectCls = `rounded-lg border border-line bg-surface px-2.5 h-8.5 text-xs text-foreground cursor-pointer hover:border-accent/60 ${FOCUS_RING}`;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row min-h-14 shrink-0 sm:items-center justify-between border-b border-line px-3 sm:px-4 py-2 sm:py-0 gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-accent" />
          <h1 className="text-sm font-bold">Thống kê công việc</h1>
          <UiTooltip content="Bấm thẻ chỉ số để xem task. Xuất Excel tải đúng dữ liệu đang lọc." side="bottom">
            <button type="button" aria-label="Hướng dẫn sử dụng" className={`rounded p-1 text-muted hover:text-foreground ${FOCUS_RING}`}>
              <Info className="h-3.5 w-3.5" aria-hidden />
            </button>
          </UiTooltip>
          <span className="hidden md:inline text-xs text-muted">
            —{" "}
            {viewScope === "ALL"
              ? memberFilter === "ALL"
                ? "toàn bộ nhân sự trên hệ thống"
                : `${memberOptions.find((u) => u.id === memberFilter)?.name ?? "thành viên"} • toàn hệ thống`
              : viewScope === "TEAM"
                ? memberFilter === "ALL"
                  ? `${activeTeams.length === 1 ? `nhóm ${activeTeams[0].name}` : `${activeTeams.length} nhóm`} (${memberOptions.length} thành viên)`
                  : `${memberOptions.find((m) => m.id === memberFilter)?.name ?? "thành viên"} • ${activeTeams.length === 1 ? `nhóm ${activeTeams[0].name}` : "nhóm"}`
                : "task được giao cho bạn trên các dự án"}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
          <ExportButton
            onClick={handleExport}
            disabled={!data}
            exporting={exporting}
            disabledTitle={range ? "Đang tải dữ liệu…" : "Chọn khoảng ngày hợp lệ"}
          />
          <button
            type="button"
            onClick={handleRefresh}
            className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-semibold text-foreground hover:bg-surface-2 cursor-pointer ${FOCUS_RING}`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isValidating ? "animate-spin" : ""}`} aria-hidden />
            Làm mới
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-4">
        {exportError && (
          <div role="alert" className="sticky top-0 z-20 flex items-center justify-between gap-2 rounded-xl border border-accent/40 bg-accent-subtle p-3 text-xs font-semibold text-foreground">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
              Không xuất được Excel: {exportError}
            </span>
            <button type="button" onClick={() => setExportError(null)} className={`cursor-pointer rounded px-2 py-0.5 text-foreground underline hover:text-accent ${FOCUS_RING}`}>
              Đóng
            </button>
          </div>
        )}
        {exportDone && (
          <div role="status" className="sticky top-0 z-20 flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3 text-xs font-semibold text-foreground">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
              Đã tải {exportDone}
            </span>
            <button type="button" onClick={() => setExportDone(null)} className={`cursor-pointer rounded px-2 py-0.5 text-foreground underline hover:text-accent ${FOCUS_RING}`}>
              Đóng
            </button>
          </div>
        )}

        {/* Banner hướng dẫn cho Quản trị viên khi xem cá nhân không có task */}
        {viewScope === "ME" && s?.scopedTotal === 0 && data?.isAdmin && (
          <div className="rounded-xl border border-accent/40 bg-accent-subtle p-3 text-xs text-foreground flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-accent" aria-hidden />
              <span>
                Tài khoản <strong>Quản trị viên KZTEK</strong> hiện chưa có công việc cá nhân nào được giao trực tiếp. Bạn có thể chọn <strong>&quot;Toàn bộ nhân sự&quot;</strong> hoặc lọc theo từng nhóm/thành viên để xem dữ liệu dự án!
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleScopeChange("ALL")}
              className={`px-3 py-1 bg-accent text-white font-bold rounded-lg text-xs hover:bg-accent/90 transition-all shadow-sm cursor-pointer whitespace-nowrap ${FOCUS_RING}`}
            >
              Xem toàn bộ nhân sự →
            </button>
          </div>
        )}

        {/* Bộ lọc: kỳ bên trái; phạm vi / nhóm / thành viên / dự án nhỏ gọn bên phải cùng hàng */}
        <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3">
          <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
            <CalendarRange className="h-4 w-4 shrink-0 text-muted" aria-hidden />
            <div className="flex max-w-full min-w-0 shrink items-center overflow-x-auto no-scrollbar rounded-lg border border-line bg-surface p-1">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={preset === p.id}
                  onClick={() => setPreset(p.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${FOCUS_RING} ${
                    preset === p.id ? "bg-accent text-white font-semibold shadow-sm" : "text-muted hover:text-foreground"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {preset === "custom" && (
              <div className="flex w-full items-center gap-1.5 text-xs sm:w-auto lg:shrink-0">
                <input
                  type="date"
                  aria-label="Từ ngày"
                  value={customFrom}
                  max={customTo}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className={`h-8.5 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-xs text-foreground sm:flex-none ${FOCUS_RING}`}
                />
                <span className="text-muted">→</span>
                <input
                  type="date"
                  aria-label="Đến ngày"
                  value={customTo}
                  min={customFrom}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className={`h-8.5 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-xs text-foreground sm:flex-none ${FOCUS_RING}`}
                />
              </div>
            )}
            <div className="flex w-full flex-wrap items-start gap-2 sm:ml-auto sm:w-auto sm:justify-end lg:min-w-0 lg:flex-1 lg:flex-nowrap">
              {/* Phạm vi + nhóm + thành viên */}
              {(canTeam || meta?.isAdmin) && (
                <select
                  aria-label="Phạm vi thống kê"
                  title="Phạm vi"
                  value={viewScope}
                  onChange={(e) => handleScopeChange(e.target.value as ViewScope)}
                  className={`${selectCls} min-w-[150px] max-w-[220px] flex-1 sm:flex-none lg:min-w-[110px] lg:max-w-[200px] lg:flex-1`}
                >
                  <option value="ME">Cá nhân (của tôi)</option>
                  {canTeam && <option value="TEAM">Nhóm</option>}
                  {canAll && <option value="ALL">Toàn bộ nhân sự (Hệ thống)</option>}
                </select>
              )}

              {/* Nhóm: 1 nhóm -> khóa; nhiều nhóm -> chọn đơn/nhiều. Nhãn ẩn trực quan (vẫn đọc được qua aria-labelledby); hint khóa chỉ hiện trên mobile, desktop dùng tooltip */}
              {canTeam && viewScope === "TEAM" && (
                <div className="min-w-[150px] max-w-[220px] flex-1 sm:w-[190px] sm:flex-none lg:w-auto lg:min-w-[110px] lg:max-w-[200px] lg:flex-1 [&>div>div:first-child]:sr-only sm:[&_p]:hidden">
                  <MultiSelect
                    label="Nhóm"
                    options={teams.map((t) => ({ value: t.id, label: t.name, hint: `${t.members.length} người` }))}
                    value={maxScope === "one_team" && lockedTeamId ? [lockedTeamId] : teamIds}
                    onChange={handleTeamsChange}
                    placeholder={maxScope === "all" ? "Tất cả nhóm" : "Tất cả nhóm tôi phụ trách"}
                    locked={maxScope === "one_team"}
                    lockedHint={LOCKED_HINT}
                  />
                </div>
              )}

              {(viewScope === "TEAM" || viewScope === "ALL") && memberOptions.length > 0 && (
                <select
                  aria-label="Lọc theo thành viên"
                  title="Thành viên"
                  value={memberFilter}
                  onChange={(e) => setMemberFilter(e.target.value)}
                  className={`${selectCls} min-w-[150px] max-w-[220px] flex-1 sm:flex-none lg:min-w-[110px] lg:max-w-[200px] lg:flex-1`}
                >
                  <option value="ALL">{viewScope === "ALL" ? "Tất cả nhân sự" : "Tất cả thành viên"}</option>
                  {memberOptions.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              )}

              <div className="min-w-[150px] max-w-[220px] flex-1 sm:w-[190px] sm:flex-none lg:w-auto lg:min-w-[110px] lg:max-w-[200px] lg:flex-1 [&>div>div:first-child]:sr-only">
                <MultiSelect
                  label="Dự án"
                  options={(meta?.projects ?? []).map((p) => ({ value: p.id, label: p.name, hint: p.key }))}
                  value={projectIds}
                  onChange={setProjectIds}
                  placeholder="Tất cả dự án"
                />
              </div>

              {hasFilters && (
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Đặt lại bộ lọc"
                  title="Đặt lại bộ lọc"
                  className={`flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-line text-accent hover:border-accent/60 hover:bg-accent-subtle ${FOCUS_RING}`}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
          </div>

          {/* Chip dự án đã chọn */}
          {projectIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {projectIds.map((id) => {
                const p = meta?.projects.find((x) => x.id === id);
                if (!p) return null;
                return (
                  <span key={id} className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                    Dự án: {p.name}
                    <button
                      type="button"
                      onClick={() => setProjectIds(projectIds.filter((x) => x !== id))}
                      aria-label={`Bỏ lọc dự án ${p.name}`}
                      className={`cursor-pointer rounded-full text-muted hover:text-foreground ${FOCUS_RING}`}
                    >
                      <X className="h-3 w-3" aria-hidden />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {!range && (
          <div role="alert" className="flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent-subtle p-3 text-xs font-semibold text-foreground">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
            Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.
          </div>
        )}

        {range && !data && (
          <div role={error ? "alert" : "status"} className="text-sm text-muted">
            {loading ? (
              <StatsSkeleton />
            ) : error ? (
              <div className="flex h-60 flex-col items-center justify-center gap-3">
                <span className="flex items-center gap-1.5 font-semibold text-foreground">
                  <AlertTriangle className="h-4 w-4 text-accent" aria-hidden />
                  {String((error as Error).message ?? error)}
                </span>
                <button
                  type="button"
                  onClick={() => revalidate()}
                  className={`rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white hover:bg-accent/90 cursor-pointer ${FOCUS_RING}`}
                >
                  Thử lại
                </button>
              </div>
            ) : null}
          </div>
        )}

        {data && s && (
          <>
            {/* Đang tải lại: thanh tiến trình cam mảnh + làm mờ nội dung (aria-busy) */}
            {isValidating && (
              <div className="h-0.5 w-full overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <div className="h-full w-full animate-pulse bg-accent" />
              </div>
            )}
            <div aria-busy={isValidating} className={`space-y-4 transition-opacity ${isValidating ? "opacity-60" : ""}`}>
            {error != null && (
              <div role="alert" className="flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent-subtle p-3 text-xs font-semibold text-foreground">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                {String((error as Error).message ?? error)}
              </div>
            )}

            {/* KPI */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
              <Kpi
                label="Được giao trong kỳ"
                value={s.assigned}
                hint="task mới"
                icon={<Inbox className="h-4 w-4 text-muted" aria-hidden />}
                onClick={() => openDetail("assigned", "Được giao trong kỳ")}
              />
              <Kpi
                label="Hoàn thành trong kỳ"
                value={s.completed}
                hint="task"
                icon={<CheckCircle2 className="h-4 w-4 text-muted-light" aria-hidden />}
                onClick={() => openDetail("completed", "Hoàn thành trong kỳ")}
              />
              <Kpi
                label="Đang làm / review"
                value={s.inProgress}
                hint={`/ ${s.open} đang mở`}
                icon={<Clock className="h-4 w-4 text-muted-light" aria-hidden />}
                onClick={() => openDetail("inProgress", "Đang làm / review")}
              />
              <Kpi
                label="Quá hạn (hiện tại)"
                value={s.overdue}
                hint="task"
                icon={<AlertTriangle className={`h-4 w-4 ${s.overdue > 0 ? "text-accent" : "text-muted"}`} aria-hidden />}
                valueClass={s.overdue > 0 ? "text-accent" : "text-foreground"}
                highlight={s.overdue > 0}
                onClick={() => openDetail("overdue", "Quá hạn (hiện tại)")}
              />
              <Kpi
                label="Đúng hạn"
                value={s.onTimeRate === null ? "—" : `${s.onTimeRate}%`}
                hint={s.completedWithDue > 0 ? `${s.completedOnTime}/${s.completedWithDue} có hạn` : "chưa có task có hạn"}
                icon={<Target className="h-4 w-4 text-accent" aria-hidden />}
                onClick={() => openDetail("completedWithDue", "Đúng hạn: task hoàn thành trong kỳ có hạn")}
              />
              <Kpi
                label="Story points hoàn thành"
                value={s.completedPoints}
                hint="pts"
                icon={<Zap className="h-4 w-4 text-accent" aria-hidden />}
                valueClass="text-accent"
                onClick={() => openDetail("points", "Story points hoàn thành")}
              />
            </div>

            {/* Xu hướng */}
            <div className="rounded-xl border border-line bg-surface p-4">
              <div className="mb-3 flex items-center gap-2 flex-wrap">
                <TrendingUp className="h-4 w-4 text-accent" aria-hidden />
                <h2 className="text-sm font-semibold">
                  Xu hướng theo {data.range.granularity === "day" ? "ngày" : "tuần"}
                </h2>
                <span className="text-xs text-muted">
                  {format(new Date(data.range.from), "dd/MM/yyyy")} – {format(new Date(data.range.to), "dd/MM/yyyy")}
                  {data.range.granularity === "week" && " (mỗi điểm = tuần bắt đầu từ thứ Hai)"}
                </span>
                <div className="ml-auto flex items-center gap-1.5 text-[11px] text-muted" role="group" aria-label="Chọn chuỗi để xem task khi bấm điểm trên biểu đồ">
                  Bấm điểm để xem:
                  {(
                    [
                      ["completed", "Hoàn thành"],
                      ["assigned", "Được giao mới"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={trendPick === id}
                      onClick={() => setTrendPick(id)}
                      className={`cursor-pointer rounded-full border px-2.5 py-0.5 font-medium ${FOCUS_RING} ${
                        trendPick === id ? "border-accent bg-accent text-white" : "border-line hover:border-accent/60 hover:text-foreground"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {trendData.some((r) => r.completed > 0 || r.assigned > 0) ? (
                <>
                  <ResponsiveContainer width="100%" height={260}>
                    <LineChart
                      data={trendData}
                      style={{ cursor: "pointer" }}
                      onClick={(state) => {
                        const idx = Number(state?.activeIndex);
                        const row = Number.isInteger(idx) ? trendData[idx] : undefined;
                        if (!row) return;
                        openDetail(`trend:${trendPick}:${row.bucket}`, `${trendPick === "completed" ? "Hoàn thành" : "Được giao mới"} · ${row.label}`);
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={GRID_COLOR} vertical={false} />
                      <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={12} />
                      <YAxis tick={AXIS_TICK} allowDecimals={false} width={28} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line
                        type="monotone"
                        dataKey="completed"
                        name="Hoàn thành"
                        stroke="#F05922"
                        strokeWidth={2}
                        dot={{ r: 3, fill: "#F05922" }}
                        activeDot={{ r: 5 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="assigned"
                        name="Được giao mới"
                        stroke={assignedColor}
                        strokeWidth={2}
                        strokeDasharray="6 4"
                        dot={{ r: 3, fill: assignedColor }}
                        activeDot={{ r: 5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>

                  {/* Lối thay thế cho bàn phím / cảm ứng: mỗi kỳ có số liệu là một nút mở danh sách */}
                  <div className="mt-2">
                    <button
                      type="button"
                      aria-expanded={trendListOpen}
                      aria-controls="trend-bucket-list"
                      onClick={() => setTrendListOpen((o) => !o)}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-xs font-semibold text-foreground hover:border-accent/60 hover:bg-surface-2 ${FOCUS_RING}`}
                    >
                      <List className="h-3.5 w-3.5 text-accent" aria-hidden />
                      {trendListOpen ? "Ẩn danh sách theo kỳ" : "Xem danh sách theo kỳ"}
                    </button>
                    {trendListOpen && (
                      <div id="trend-bucket-list" className="mt-2 max-h-56 overflow-auto rounded-lg border border-line">
                        <table className="w-full text-xs">
                          <caption className="sr-only">
                            Số task hoàn thành và được giao mới theo {data.range.granularity === "day" ? "ngày" : "tuần"}; bấm số để xem danh sách task
                          </caption>
                          <thead className="sticky top-0 bg-surface-2 text-muted">
                            <tr>
                              <th scope="col" className="px-3 py-1.5 text-left font-medium">{data.range.granularity === "day" ? "Ngày" : "Tuần"}</th>
                              <th scope="col" className="px-3 py-1.5 text-right font-medium">Hoàn thành</th>
                              <th scope="col" className="px-3 py-1.5 text-right font-medium">Được giao mới</th>
                            </tr>
                          </thead>
                          <tbody>
                            {trendData
                              .filter((r) => r.completed > 0 || r.assigned > 0)
                              .map((r) => (
                                <tr key={r.bucket} className="border-t border-line">
                                  <th scope="row" className="px-3 py-1.5 text-left font-medium text-foreground">{r.label}</th>
                                  {(["completed", "assigned"] as const).map((kind) => (
                                    <td key={kind} className="px-3 py-1 text-right">
                                      <button
                                        type="button"
                                        disabled={r[kind] === 0}
                                        onClick={() =>
                                          openDetail(`trend:${kind}:${r.bucket}`, `${kind === "completed" ? "Hoàn thành" : "Được giao mới"} · ${r.label}`)
                                        }
                                        aria-label={`Xem ${r[kind]} task ${kind === "completed" ? "hoàn thành" : "được giao mới"} ${r.label}`}
                                        className={`min-w-8 cursor-pointer rounded-md border border-line px-2 py-0.5 font-semibold text-foreground hover:border-accent/60 disabled:cursor-default disabled:border-transparent disabled:font-normal disabled:text-muted ${FOCUS_RING}`}
                                      >
                                        {r[kind]}
                                      </button>
                                    </td>
                                  ))}
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex h-60 items-center justify-center text-xs text-muted">
                  Không có task được giao hoặc hoàn thành trong khoảng thời gian này
                </div>
              )}
            </div>

            {/* So sánh thành viên trong nhóm / toàn bộ nhân sự */}
            {isMultiView && data.memberDist.length > 0 && (
              <MemberTable rows={data.memberDist} selectedId={memberFilter} onSelect={(id) => setMemberFilter(id)} />
            )}

            {/* Phân bố */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Trạng thái */}
              <div className="rounded-xl border border-line bg-surface p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Layers className="h-4 w-4 text-accent" />
                  <h2 className="text-sm font-semibold">Theo trạng thái</h2>
                  <button
                    type="button"
                    onClick={() => openDetail("scoped", "Task liên quan tới kỳ")}
                    className={`rounded text-xs text-foreground underline underline-offset-2 hover:text-accent cursor-pointer ${FOCUS_RING}`}
                    aria-label={`Xem ${s.scopedTotal} task liên quan tới kỳ`}
                  >
                    ({s.scopedTotal} task)
                  </button>
                </div>
                <DistList
                  ariaVerb="trạng thái"
                  hint="Bấm một dòng để xem task"
                  rows={data.statusDist.map((d) => ({
                    key: d.status,
                    label: STATUS_LABELS[d.status] ?? d.status,
                    color: STATUS_COLORS[d.status] ?? "#CBCBCB",
                    count: d.count,
                  }))}
                  onSelect={(key, label) => openDetail(`status:${key}`, `Trạng thái: ${label}`)}
                />
              </div>

              {/* Độ ưu tiên */}
              <div className="rounded-xl border border-line bg-surface p-4">
                <div className="mb-3 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-accent" />
                  <h2 className="text-sm font-semibold">Theo độ ưu tiên</h2>
                </div>
                <DistList
                  ariaVerb="độ ưu tiên"
                  hint="Bấm một dòng để xem task"
                  rows={data.priorityDist.map((d) => ({
                    key: d.priority,
                    label: PRIORITY_LABELS[d.priority] ?? d.priority,
                    color: PRIORITY_COLORS[d.priority] ?? "#CBCBCB",
                    count: d.count,
                  }))}
                  onSelect={(key, label) => openDetail(`priority:${key}`, `Độ ưu tiên: ${label}`)}
                />
              </div>

              {/* Dự án */}
              <div className="rounded-xl border border-line bg-surface p-4">
                <div className="mb-3 flex items-center gap-2">
                  <FolderKanban className="h-4 w-4 text-accent" />
                  <h2 className="text-sm font-semibold">Theo dự án</h2>
                </div>
                {data.projectDist.length > 0 ? (
                  <div className="max-h-[220px] overflow-y-auto pr-1">
                    <DistList
                      hint="Bấm một dòng để xem task"
                      ariaVerb="dự án"
                      rows={data.projectDist.map((p) => ({
                        key: p.projectId,
                        label: `[${p.key}] ${p.name}`,
                        color: "#4A3F8C",
                        count: p.total,
                        sub: { done: p.done, open: p.open },
                      }))}
                      onSelect={(key, label) => openDetail(`project:${key}`, `Dự án: ${label}`)}
                    />
                    <div className="mt-2 flex gap-3 text-[11px] text-muted">
                      <span className="flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "#4A3F8C", boxShadow: `inset 0 0 0 1px ${EDGE_COLOR}` }} aria-hidden /> Hoàn thành
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-accent" aria-hidden /> Chưa xong
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex h-[200px] items-center justify-center text-xs text-muted">Chưa có dữ liệu</div>
                )}
              </div>
            </div>

            {/* Danh sách quá hạn / sắp đến hạn */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <TaskList
                title="Task quá hạn"
                icon={<AlertTriangle className="h-4 w-4 text-accent" />}
                tasks={data.overdueTasks}
                total={s.overdue}
                emptyText="Không có task nào quá hạn."
                danger
                currentProjectId={currentProjectId}
                showAssignee={isMultiView}
                onShowAll={() => openDetail("overdue", "Quá hạn (hiện tại)")}
              />
              <TaskList
                title="Sắp đến hạn (7 ngày tới)"
                icon={<CalendarClock className="h-4 w-4 text-muted-light" aria-hidden />}
                tasks={data.upcomingTasks}
                total={s.upcoming}
                emptyText="Không có task nào đến hạn trong 7 ngày tới."
                currentProjectId={currentProjectId}
                showAssignee={isMultiView}
                onShowAll={() => openDetail("upcoming", "Sắp đến hạn (7 ngày tới)")}
              />
            </div>

            <p className="text-[11px] text-muted">
              Ghi chú: “Được giao trong kỳ” tính theo ngày tạo task (đang được giao cho {isMultiView ? "thành viên" : "bạn"}); “Hoàn thành” theo thời
              điểm chuyển sang Hoàn thành. Phân bố trạng thái/ưu tiên/dự án gồm các task còn mở hoặc hoàn thành trong kỳ.
              Quá hạn & sắp đến hạn là số liệu tại thời điểm hiện tại.
            </p>
            </div>
          </>
        )}
      </div>

      <StatsDetailModal
        target={detailTarget}
        baseUrl={apiUrl}
        tzOffsetMinutes={tzOffset}
        onClose={() => setDetailTarget(null)}
      />
    </div>
  );
}

/** Modal danh sách task của 1 chỉ số: gọi API với đúng bộ lọc đang áp dụng + detail=<key>. */
function StatsDetailModal({
  target,
  baseUrl,
  tzOffsetMinutes,
  onClose,
}: {
  target: DetailTarget | null;
  baseUrl: string | null;
  tzOffsetMinutes: number;
  onClose: () => void;
}) {
  const [result, setResult] = useState<{ key: string; data: DetailResponse | null; error: string | null } | null>(null);
  const [tick, setTick] = useState(0);

  const reqKey = target && baseUrl ? `${baseUrl}&detail=${encodeURIComponent(target.key)}#${tick}` : null;

  useEffect(() => {
    if (!reqKey) return;
    const ctrl = new AbortController();
    fetch(reqKey.slice(0, reqKey.lastIndexOf("#")), { signal: ctrl.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? "Không tải được danh sách");
        setResult({ key: reqKey, data: body as DetailResponse, error: null });
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        setResult({ key: reqKey, data: null, error: err instanceof Error ? err.message : "Lỗi kết nối máy chủ" });
      });
    return () => ctrl.abort();
  }, [reqKey]);

  const current = result && result.key === reqKey ? result : null;
  const tasks = useMemo(() => current?.data?.tasks ?? [], [current]);
  const d = current?.data;
  const fmtLocal = (iso: string) => format(new Date(iso), "dd/MM/yyyy");

  return (
    <TaskListDialog
      visible={!!target}
      title={target?.title ?? ""}
      subtitle={
        d
          ? `${d.total} task${d.points != null ? ` · ${d.points} pts` : ""} · kỳ ${fmtLocal(d.period.from)} – ${fmtLocal(d.period.to)}`
          : current?.error
            ? "Không tải được dữ liệu"
            : "Đang tải..."
      }
      loading={!!target && !current}
      error={current?.error ?? null}
      tasks={tasks}
      truncated={d?.truncated}
      total={d?.total}
      resetKey={target?.key ?? ""}
      tzOffsetMinutes={tzOffsetMinutes}
      onRetry={() => setTick((t) => t + 1)}
      onClose={() => {
        setResult(null);
        onClose();
      }}
    />
  );
}

/** Nút Xuất Excel (CTA duy nhất ở header): chỉ khóa khi chưa có dữ liệu hoặc đang xuất. */
function ExportButton({
  onClick,
  disabled,
  exporting,
  disabledTitle,
  className = "",
}: {
  onClick: () => void;
  disabled: boolean;
  exporting: boolean;
  disabledTitle?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || exporting}
      aria-busy={exporting}
      title={disabled ? disabledTitle : undefined}
      className={`flex h-9 min-w-[7.5rem] items-center justify-center gap-1.5 rounded-lg bg-[#217346] px-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#1a5c38] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-offset-2 ${FOCUS_RING} focus-visible:ring-[#217346] ${className}`}
    >
      {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileSpreadsheet className="h-4 w-4" aria-hidden />}
      {exporting ? "Đang xuất..." : "Xuất Excel"}
    </button>
  );
}

/** Khung xương lần tải đầu tiên (thay cho dòng chữ "Đang tải..."). */
function StatsSkeleton() {
  return (
    <div className="space-y-4" aria-busy>
      <span className="sr-only">Đang tải thống kê...</span>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border border-line bg-surface-2" />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-xl border border-line bg-surface-2" aria-hidden />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3" aria-hidden>
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="h-60 animate-pulse rounded-xl border border-line bg-surface-2" />
        ))}
      </div>
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  icon,
  valueClass = "text-foreground",
  highlight = false,
  onClick,
}: {
  label: string;
  value: number | string;
  hint?: string;
  icon: ReactNode;
  valueClass?: string;
  highlight?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${value}${hint ? ` ${hint}` : ""}. Bấm để xem danh sách task`}
      className={`block w-full cursor-pointer rounded-xl border p-3 text-left shadow-sm transition hover:border-accent/60 active:scale-[0.98] sm:p-4 ${FOCUS_RING} ${
        highlight ? "border-accent/40 bg-accent-subtle" : "border-line bg-surface"
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span className="truncate">{label}</span>
        {icon}
      </div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className={`text-xl sm:text-2xl font-bold ${valueClass}`}>{value}</span>
        {hint && <span className="text-[11px] text-muted truncate">{hint}</span>}
      </div>
      {/* Gợi ý bấm được (không có hover trên cảm ứng) */}
      <div className="mt-1.5 flex items-center gap-0.5 text-[11px] font-medium text-foreground" aria-hidden>
        Xem task
        <ChevronRight className="h-3.5 w-3.5 text-accent" />
      </div>
    </button>
  );
}

function MemberTable({
  rows,
  selectedId,
  onSelect,
}: {
  rows: MemberStat[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  // Mặc định thu gọn: nhóm/quản lý nhiều thành viên đỡ tốn diện tích
  const [expanded, setExpanded] = useState(false);
  const memberCount = rows.filter((m) => m.userId !== UNASSIGNED_ID).length;
  return (
    <div className="rounded-xl border border-line bg-surface">
      <div className={`flex items-center justify-between gap-2 px-4 py-3 ${expanded ? "border-b border-line" : ""}`}>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls="member-table-body"
          className={`flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md text-left ${FOCUS_RING}`}
        >
          <ChevronRight
            className={`h-4 w-4 shrink-0 text-muted transition-transform ${expanded ? "rotate-90" : ""}`}
            aria-hidden
          />
          <Users className="h-4 w-4 shrink-0 text-accent" aria-hidden />
          <h2 className="text-sm font-semibold">Hiệu suất theo thành viên</h2>
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">
            {memberCount} thành viên
          </span>
          <span className="ml-auto shrink-0 text-[11px] font-medium text-muted">
            {expanded ? "Thu gọn" : "Mở rộng"}
          </span>
        </button>
        {selectedId !== "ALL" && (
          <button
            type="button"
            onClick={() => onSelect("ALL")}
            className={`rounded text-xs font-semibold text-foreground underline underline-offset-2 hover:text-accent cursor-pointer ${FOCUS_RING}`}
          >
            Xem cả nhóm
          </button>
        )}
      </div>
      <div id="member-table-body" hidden={!expanded} className="overflow-x-auto">
        <table className="w-full text-xs">
          <caption className="sr-only">Hiệu suất theo thành viên; bấm tên thành viên để lọc theo người đó</caption>
          <thead>
            <tr className="text-left text-muted">
              <th scope="col" className="px-4 py-2 font-medium">Thành viên</th>
              <th scope="col" className="px-3 py-2 font-medium text-right">Được giao</th>
              <th scope="col" className="px-3 py-2 font-medium text-right">Hoàn thành</th>
              <th scope="col" className="px-3 py-2 font-medium text-right">Points</th>
              <th scope="col" className="px-3 py-2 font-medium text-right">Đang làm</th>
              <th scope="col" className="px-3 py-2 font-medium text-right">Đang mở</th>
              <th scope="col" className="px-3 py-2 font-medium text-right">Quá hạn</th>
              <th scope="col" className="px-4 py-2 font-medium text-right">Đúng hạn</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              // Dòng "Chưa gán / nhân sự đã nghỉ" chỉ để cộng khớp tổng, không lọc được
              const selectable = m.userId !== UNASSIGNED_ID;
              const nameCell = (
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                    style={{ backgroundColor: m.avatarColor }}
                    aria-hidden
                  >
                    {m.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 text-left">
                    <div className="font-medium text-foreground truncate">{m.name}</div>
                    {m.title && <div className="text-[10px] text-muted truncate">{m.title}</div>}
                  </div>
                </div>
              );
              return (
                <tr
                  key={m.userId}
                  // Bấm cả dòng cũng lọc (nút tên bên trong là đích cho bàn phím; click nút nổi bọt lên đây)
                  onClick={selectable ? () => onSelect(m.userId) : undefined}
                  title={selectable ? "Lọc theo thành viên này" : undefined}
                  className={`border-t border-line transition-colors ${selectable ? "cursor-pointer hover:bg-surface-2" : ""} ${
                    selectedId === m.userId ? "bg-accent-subtle" : ""
                  }`}
                >
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    {selectable ? (
                      <button
                        type="button"
                        aria-pressed={selectedId === m.userId}
                        className={`block w-full cursor-pointer rounded-md ${FOCUS_RING}`}
                      >
                        {nameCell}
                      </button>
                    ) : (
                      nameCell
                    )}
                  </th>
                  <td className="px-3 py-2 text-right">{m.assigned}</td>
                  <td className="px-3 py-2 text-right font-semibold text-foreground">{m.completed}</td>
                  <td className="px-3 py-2 text-right text-foreground">{m.completedPoints}</td>
                  <td className="px-3 py-2 text-right">{m.inProgress}</td>
                  <td className="px-3 py-2 text-right">{m.open}</td>
                  <td className={`px-3 py-2 text-right ${m.overdue > 0 ? "font-bold text-foreground" : "text-muted"}`}>
                    {m.overdue > 0 && <AlertTriangle className="mr-1 inline h-3 w-3 text-accent" aria-hidden />}
                    {m.overdue}
                  </td>
                  <td className="px-4 py-2 text-right">{m.onTimeRate === null ? "—" : `${m.onTimeRate}%`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Navy đậm / Navy nhạt chìm trên nền tối -> thêm viền sáng
const needsEdge = (color: string) => color === "#251C53" || color === "#4A3F8C";

type DistRow = { key: string; label: string; color: string; count: number; sub?: { done: number; open: number } };

// Danh sách thanh ngang HTML dùng chung cho 3 thẻ phân bố; mỗi dòng là một nút bấm
function DistList({
  rows,
  total,
  ariaVerb,
  hint,
  onSelect,
}: {
  rows: DistRow[];
  total?: number;
  ariaVerb: string;
  hint?: string;
  onSelect: (key: string, label: string) => void;
}) {
  if (rows.every((r) => r.count === 0)) {
    return <div className="flex h-[200px] items-center justify-center text-xs text-muted">Chưa có dữ liệu</div>;
  }
  const sum = total ?? rows.reduce((a, r) => a + r.count, 0);
  const rowCls = "grid w-full min-h-9 items-center gap-x-2 rounded-md border border-transparent px-1.5 py-1.5 text-left grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)_4rem] sm:grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)_4.5rem]";
  return (
    <>
      {hint && <p className="mb-2 text-[11px] leading-4 text-muted">{hint}</p>}
      <ul role="list" className="space-y-0.5">
        {rows.map((r) => {
          const edge = needsEdge(r.color);
          const pct = sum > 0 ? Math.round((r.count / sum) * 100) : 0;
          const dot = (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: r.color, boxShadow: edge ? `inset 0 0 0 1px ${EDGE_COLOR}` : undefined }}
              aria-hidden
            />
          );
          if (r.count === 0) {
            return (
              <li key={r.key}>
                <div
                  className={`${rowCls} cursor-default text-muted`}
                  aria-label={`${ariaVerb.charAt(0).toUpperCase()}${ariaVerb.slice(1)} ${r.label}: 0 task`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {dot}
                    <span className="truncate text-xs text-muted" title={r.label}>{r.label}</span>
                  </span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-surface-2" />
                  <span className="flex items-baseline justify-end gap-1 text-right">
                    <span className="font-mono text-xs font-semibold tabular-nums text-muted">{r.sub ? "0/0" : "0"}</span>
                    {!r.sub && <span className="hidden w-8 font-mono text-[11px] tabular-nums text-muted min-[400px]:inline">0%</span>}
                  </span>
                </div>
              </li>
            );
          }
          return (
            <li key={r.key}>
              <button
                type="button"
                onClick={() => onSelect(r.key, r.label)}
                aria-label={`Xem ${r.count} task ${ariaVerb} ${r.label}`}
                className={`group ${rowCls} cursor-pointer transition-colors hover:border-accent/60 hover:bg-surface-2 active:scale-[0.99] ${FOCUS_RING} focus-visible:ring-offset-1`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {dot}
                  <span className="truncate text-xs text-foreground" title={r.label}>{r.label}</span>
                </span>
                <span className={`h-2.5 overflow-hidden rounded-full bg-surface-2 ${r.sub ? "flex gap-0.5" : ""}`}>
                  {r.sub ? (
                    <>
                      {r.sub.done > 0 && (
                        <span
                          className="h-full rounded-full"
                          style={{ width: `${(r.sub.done / r.count) * 100}%`, backgroundColor: "#4A3F8C", boxShadow: `inset 0 0 0 1px ${EDGE_COLOR}` }}
                          title={`Hoàn thành: ${r.sub.done}`}
                        />
                      )}
                      {r.sub.open > 0 && (
                        <span
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${(r.sub.open / r.count) * 100}%` }}
                          title={`Chưa xong: ${r.sub.open}`}
                        />
                      )}
                    </>
                  ) : (
                    <span
                      className="block h-full rounded-full transition-[width]"
                      style={{
                        width: `${pct}%`,
                        minWidth: 4,
                        backgroundColor: r.color,
                        boxShadow: edge ? `inset 0 0 0 1px ${EDGE_COLOR}` : undefined,
                      }}
                    />
                  )}
                </span>
                <span className="flex items-baseline justify-end gap-1 text-right">
                  <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                    {r.sub ? `${r.sub.done}/${r.count}` : r.count}
                  </span>
                  {!r.sub && <span className="hidden w-8 font-mono text-[11px] tabular-nums text-muted min-[400px]:inline">{pct}%</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function TaskList({
  title,
  icon,
  tasks,
  total,
  emptyText,
  danger = false,
  currentProjectId,
  showAssignee = false,
  onShowAll,
}: {
  title: string;
  icon: ReactNode;
  tasks: TaskItem[];
  total: number;
  emptyText: string;
  danger?: boolean;
  currentProjectId: string;
  showAssignee?: boolean;
  onShowAll: () => void;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4 space-y-3">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          {icon}
          {title}
        </span>
        {total > 0 && <span className="font-bold text-foreground">{total}</span>}
      </h2>
      {tasks.length > 0 ? (
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {tasks.map((t) => (
            <Link
              key={t.id}
              href={`/projects/${t.project.id || currentProjectId}/board?taskId=${t.id}`}
              className={`flex items-center justify-between rounded-lg border p-2.5 text-xs transition-colors hover:bg-surface-2 ${FOCUS_RING} ${
                danger ? "border-accent/40 bg-accent-subtle" : "border-line"
              }`}
            >
              <div className="min-w-0 flex-1 pr-2">
                <div className="font-medium text-foreground truncate">
                  <span className="text-muted">
                    {t.project.key}-{t.number}
                  </span>{" "}
                  {t.title}
                </div>
                <div className="text-[11px] flex items-center gap-1.5 mt-0.5 text-muted">
                  <Clock className={`h-3 w-3 ${danger ? "text-accent" : ""}`} aria-hidden />
                  {showAssignee && t.assignee && `${t.assignee.name} • `}
                  Hạn: {fmtDue(t.dueDate)} • {STATUS_LABELS[t.status] ?? t.status}
                  {t.storyPoints != null && ` • ${t.storyPoints} pts`}
                </div>
              </div>
              <Pill color={PRIORITY_COLORS[t.priority] ?? "#CBCBCB"}>{PRIORITY_LABELS[t.priority] ?? t.priority}</Pill>
            </Link>
          ))}
          {total > tasks.length && (
            <button
              type="button"
              onClick={onShowAll}
              className={`w-full cursor-pointer rounded text-center text-[11px] font-semibold text-foreground underline underline-offset-2 hover:text-accent ${FOCUS_RING}`}
            >
              … và {total - tasks.length} task khác — xem tất cả {total} task
            </button>
          )}
        </div>
      ) : (
        <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-line text-xs text-muted">
          {emptyText}
        </div>
      )}
    </div>
  );
}
