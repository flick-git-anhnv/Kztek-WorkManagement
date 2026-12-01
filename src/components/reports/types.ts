// Kiểu dữ liệu + hằng số dùng chung cho trang Báo cáo (khớp contract của /api/projects/[projectId]/reports)

export type Scope = "multi_team" | "one_team" | "self";

export type MetricKey =
  | "created"
  | "completed"
  | "overdue"
  | "open"
  | "inProgress"
  | "inReview"
  | "todo"
  | "backlog"
  | "unassigned"
  | "all";

export type ReportFilters = {
  projectIds: string[];
  teamIds: string[];
  userIds: string[];
  from: string;
  to: string;
  defaultPeriod: boolean;
};

export type ReportOptions = {
  projects: { id: string; key: string; name: string }[];
  teams: { id: string; name: string; code: string | null; color: string | null; leaderId: string | null; memberCount: number }[];
  users: { id: string; name: string; email: string; avatarColor: string; title: string | null; teamId: string | null }[];
};

export type AccountReport = {
  userId: string;
  name: string;
  email: string;
  avatarColor: string;
  title: string | null;
  role: string;
  team: { id: string; name: string } | null;
  summary: {
    totalAssigned: number;
    done: number;
    inProgress: number;
    inReview: number;
    todo: number;
    backlog: number;
    overdueCount: number;
    totalPoints: number;
    donePoints: number;
    remainingPoints: number;
    completionRate: number;
    pointsRate: number;
  };
  period: { created: number; completed: number; completedPoints: number };
  priorityBreakdown: { URGENT: number; HIGH: number; MEDIUM: number; LOW: number };
  statusBreakdown: { BACKLOG: number; TODO: number; IN_PROGRESS: number; IN_REVIEW: number; DONE: number };
  overdueTasks: {
    id: string;
    number: number;
    title: string;
    status: string;
    priority: string;
    dueDate: string | null;
    storyPoints: number | null;
  }[];
};

export type ReportData = {
  scope: Scope;
  lockedTeamId: string | null;
  filters: ReportFilters;
  options: ReportOptions;
  metrics: Record<MetricKey, { count: number; points: number }>;
  timeline: { date: string; created: number; completed: number; completedPoints: number }[];
  burndown: { date: string; ideal: number; actual: number | null }[];
  burndownSprint: { id: string; name: string; totalPoints: number } | null;
  velocity: { name: string; committed: number; completed: number; status: string }[];
  workload: {
    userId: string;
    name: string;
    avatarColor: string;
    title: string | null;
    taskCount: number;
    points: number;
    urgent: number;
  }[];
  priorityDist: { priority: string; count: number }[];
  accountReports: AccountReport[];
  summary: {
    total: number;
    done: number;
    inProgress: number;
    inReview: number;
    todo: number;
    backlog: number;
    overdue: number;
    totalPoints: number;
    donePoints: number;
    openPoints: number;
  };
  currentRole: string;
};

export type TaskDetail = {
  id: string;
  code: string;
  number: number;
  title: string;
  projectId: string;
  projectKey: string;
  projectName: string;
  status: string;
  priority: string;
  type: string;
  assignee: { id: string; name: string; avatarColor: string } | null;
  creator: { id: string; name: string; avatarColor: string };
  team: { id: string; name: string } | null;
  sprint: { id: string; name: string } | null;
  storyPoints: number | null;
  createdAt: string;
  dueDate: string | null;
  completedAt: string | null;
  isOverdue: boolean;
  labels: { name: string; color: string }[];
  // Chỉ có ở API thống kê cá nhân (/api/me/stats): hoàn thành đúng hạn? (null = không áp dụng) và các chỉ số task thuộc về
  onTime?: boolean | null;
  metrics?: string[];
};

export type DetailResponse = {
  metric: string;
  label: string;
  period: { from: string; to: string; defaultPeriod: boolean };
  total: number;
  truncated: boolean;
  points?: number;
  tasks: TaskDetail[];
};

// Bộ lọc người dùng đang chỉnh (draft). from/to rỗng = để server dùng kỳ mặc định
export type FilterDraft = {
  projectIds: string[];
  teamIds: string[];
  userIds: string[];
  from: string;
  to: string;
};

// ---- Bảng màu KZTEK ----
export const STATUS_COLORS: Record<string, string> = {
  DONE: "#251C53",
  IN_REVIEW: "#4A3F8C",
  IN_PROGRESS: "#B8B3D6",
  TODO: "#FFAA80",
  BACKLOG: "#CBCBCB",
};

export const PRIORITY_COLORS: Record<string, string> = {
  URGENT: "#F05922",
  HIGH: "#FFAA80",
  MEDIUM: "#4A3F8C",
  LOW: "#CBCBCB",
};

// Viền sáng cho các mảng Navy/Navy nhạt để không chìm trên nền tối
export const EDGE_COLOR = "#B8B3D6";

// Focus ring dùng chung cho nút/input tùy biến
export const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

// Màu chữ đọc được trên nền tương ứng
export const COLOR_TEXT: Record<string, string> = {
  "#251C53": "#FFFFFF",
  "#4A3F8C": "#FFFFFF",
  "#F05922": "#FFFFFF",
  "#B8B3D6": "#251C53",
  "#FFAA80": "#251C53",
  "#CBCBCB": "#251C53",
};

export const STATUS_LABELS: Record<string, string> = {
  DONE: "Hoàn thành",
  IN_REVIEW: "Review",
  IN_PROGRESS: "Đang làm",
  TODO: "Chờ làm",
  BACKLOG: "Backlog",
};

export const PRIORITY_LABELS: Record<string, string> = {
  URGENT: "Khẩn cấp",
  HIGH: "Cao",
  MEDIUM: "Trung bình",
  LOW: "Thấp",
};

export const METRIC_LABELS: Record<MetricKey, string> = {
  created: "Tạo trong kỳ",
  completed: "Hoàn thành trong kỳ",
  overdue: "Quá hạn",
  open: "Chưa hoàn thành",
  inProgress: "Đang làm",
  inReview: "Đang review",
  todo: "Chờ làm",
  backlog: "Backlog",
  unassigned: "Chưa gán người nhận",
  all: "Tất cả task trong phạm vi",
};

// Nhóm tham số bộ lọc -> query string gửi API (dùng chung cho request tổng hợp, modal, xuất Excel)
export function buildQuery(f: FilterDraft, extra?: Record<string, string>): string {
  const sp = new URLSearchParams();
  if (f.projectIds.length) sp.set("projectIds", f.projectIds.join(","));
  if (f.teamIds.length) sp.set("teamIds", f.teamIds.join(","));
  if (f.userIds.length) sp.set("userIds", f.userIds.join(","));
  if (f.from) sp.set("from", f.from);
  if (f.to) sp.set("to", f.to);
  for (const [k, v] of Object.entries(extra ?? {})) sp.set(k, v);
  return sp.toString();
}

// Số task tối đa API chi tiết trả về (khớp DETAIL_LIMIT phía server) — dùng cho thông báo cắt bớt ở modal / Excel
export const DETAIL_LIMIT = 2000;

/** Định dạng dd/MM/yyyy. Mặc định theo UTC; truyền `tzOffsetMinutes` (VN = 420) để hiển thị theo giờ địa phương. */
export function fmtDate(v: string | null | undefined, tzOffsetMinutes = 0): string {
  if (!v) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  const l = new Date(d.getTime() + tzOffsetMinutes * 60000);
  return `${String(l.getUTCDate()).padStart(2, "0")}/${String(l.getUTCMonth() + 1).padStart(2, "0")}/${l.getUTCFullYear()}`;
}

export function dayStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}
