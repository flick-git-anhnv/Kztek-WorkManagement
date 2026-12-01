import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getUserPermissionContext } from "@/lib/permissions-server";

const DAY_MS = 86400000;
const OPEN_STATUSES = ["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW"];
const MAX_RANGE_DAYS = 366;
// Khoảng ≤ 45 ngày vẽ xu hướng theo ngày, dài hơn thì gom theo tuần
const DAILY_BUCKET_MAX_DAYS = 45;
// Số ngày tới coi là "sắp đến hạn"
const UPCOMING_DAYS = 7;
const DETAIL_LIMIT = 2000;
// userId giả của dòng "Chưa gán / nhân sự đã nghỉ" trong memberDist (không chọn lọc được)
const UNASSIGNED_ID = "__unassigned__";

// Nhãn các chỉ số tĩnh có thể truy vấn chi tiết (detail=<key>)
const METRIC_LABELS: Record<string, string> = {
  assigned: "Được giao trong kỳ",
  completed: "Hoàn thành trong kỳ",
  inProgress: "Đang làm / review",
  open: "Đang mở",
  overdue: "Quá hạn (hiện tại)",
  upcoming: "Sắp đến hạn (7 ngày tới)",
  completedWithDue: "Hoàn thành có hạn (cơ sở tính Đúng hạn)",
  onTime: "Hoàn thành đúng hạn",
  points: "Task hoàn thành tính Story points",
  scoped: "Task liên quan tới kỳ",
  export: "Tất cả task đang hiển thị",
};

const STATUS_LABELS: Record<string, string> = {
  BACKLOG: "Backlog",
  TODO: "Chờ làm",
  IN_PROGRESS: "Đang làm",
  IN_REVIEW: "Review",
  DONE: "Hoàn thành",
};
const PRIORITY_LABELS: Record<string, string> = { URGENT: "Khẩn cấp", HIGH: "Cao", MEDIUM: "Trung bình", LOW: "Thấp" };

type Level = "all" | "team" | "self";
type MaxScope = "self" | "one_team" | "multi_team" | "all";

function csv(v: string | null): string[] {
  return v ? Array.from(new Set(v.split(",").map((s) => s.trim()).filter(Boolean))) : [];
}

/**
 * Thời điểm hết hạn thực tế của task: dueDate được lưu dạng "chỉ ngày" (00:00 UTC)
 * thì coi là hết hạn vào cuối ngày đó; nếu có giờ cụ thể thì dùng nguyên giá trị.
 */
function dueEnd(due: Date): number {
  const t = due.getTime();
  return t % DAY_MS === 0 ? t + DAY_MS - 1 : t;
}

/**
 * Thời điểm hoàn thành: ưu tiên completedAt (được set khi chuyển sang DONE);
 * task DONE cũ/import không có completedAt thì dùng updatedAt làm giá trị gần đúng.
 */
function completionTime(t: { status: string; completedAt: Date | null; updatedAt: Date }): Date | null {
  if (t.status !== "DONE") return null;
  return t.completedAt ?? t.updatedAt;
}

/**
 * GET /api/me/stats?from=ISO&to=ISO&tz=<phút lệch UTC>&projectIds=a,b&scope=me|team|all&teamIds=a,b&memberId=...
 *
 * Quyền (server ép, không tin client):
 *  - Mức tối đa người dùng có (maxScope):
 *      all        : ADMIN, hoặc (ở ít nhất 1 dự án) Owner / reports.view_accounts / reports.view_all_teams khi không phụ trách nhóm nào.
 *      multi_team : phụ trách >= 2 nhóm (Team.leaderId, hoặc quyền reports.view_all_teams / view_own_team) — chọn trong các nhóm đó.
 *      one_team   : phụ trách đúng 1 nhóm -> khóa nhóm đó (lockedTeamId), vẫn chọn được từng thành viên.
 *      self       : chỉ xem task của chính mình.
 *    Trưởng nhóm theo Team.leaderId luôn xem được nhóm mình (giữ hành vi cũ), không cần quyền reports.*.
 *  - scope=me (mặc định): task được giao cho chính người dùng.
 *  - scope=team: teamIds (CSV, tương thích teamId) giao với nhóm được phép; id ngoài phạm vi bị bỏ qua (không còn id hợp lệ -> 403).
 *    Thiếu teamIds: nhóm bị khóa / tất cả nhóm được phép. memberId lọc 1 thành viên trong các nhóm đã chọn.
 *  - scope=all (chỉ maxScope all): toàn bộ nhân sự; memberId lọc 1 người.
 *  - Task chỉ lấy ở dự án người xem có quyền truy cập; ở dự án mức 'team'/'self' chỉ thấy task của người trong phạm vi quyền.
 *  - projectIds (CSV, tương thích projectId): chọn 1 hoặc nhiều dự án, chỉ giữ dự án có quyền truy cập.
 *
 * detail=<key>: trả danh sách task (thay payload tổng hợp) với đúng bộ lọc + định nghĩa như thẻ KPI/biểu đồ:
 *   assigned | completed | inProgress | open | overdue | upcoming | completedWithDue | onTime | points | scoped | export
 *   status:<STATUS> | priority:<PRIORITY> | project:<id>   (trong tập "scoped")
 *   trend:assigned:<bucket> | trend:completed:<bucket>      (bucket = khóa điểm trên biểu đồ xu hướng)
 *   -> { metric, label, period, total, truncated, points, tasks: TaskDetail[] }  (tối đa 2000 task)
 */
export async function GET(req: NextRequest) {
  const user = await getSessionUser(req);
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });

  const sp = new URL(req.url).searchParams;
  const now = new Date();

  const to = sp.get("to") ? new Date(sp.get("to")!) : now;
  const from = sp.get("from") ? new Date(sp.get("from")!) : new Date(to.getTime() - 30 * DAY_MS);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
    return NextResponse.json({ error: "Khoảng thời gian không hợp lệ" }, { status: 400 });
  }
  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY_MS) {
    return NextResponse.json(
      { error: `Khoảng thời gian tối đa ${MAX_RANGE_DAYS} ngày` },
      { status: 400 }
    );
  }

  // Độ lệch múi giờ của trình duyệt (phút, VN = +420) để gom theo ngày/tuần đúng giờ địa phương
  const tzRaw = Number(sp.get("tz"));
  const tzMs = (Number.isFinite(tzRaw) && Math.abs(tzRaw) <= 14 * 60 ? tzRaw : 0) * 60000;
  const localDayKey = (d: Date) => new Date(d.getTime() + tzMs).toISOString().slice(0, 10);

  const rawScope = sp.get("scope");
  const scope: "me" | "team" | "all" =
    rawScope === "all" ? "all" : rawScope === "team" ? "team" : "me";
  const isAdmin = user.role === "ADMIN";

  // ---- Dự án người xem có quyền truy cập ----
  const accessibleProjects = await prisma.project.findMany({
    where: isAdmin ? {} : { OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }] },
    select: { id: true, name: true, key: true },
    orderBy: { name: "asc" },
  });

  // ---- Nhóm + nhân sự ----
  const [allTeams, me, allUsers] = await Promise.all([
    prisma.team.findMany({
      select: {
        id: true,
        name: true,
        code: true,
        color: true,
        leaderId: true,
        members: { select: { id: true, name: true, avatarColor: true, title: true } },
        leader: { select: { id: true, name: true, avatarColor: true, title: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.user.findUnique({ where: { id: user.id }, select: { teamId: true } }),
    prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, name: true, avatarColor: true, title: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const ledTeamIds = allTeams.filter((t) => t.leaderId === user.id).map((t) => t.id);

  // ---- Mức quyền theo từng dự án (cùng quy tắc với API báo cáo) ----
  const levelByProject = new Map<string, Level>();
  await Promise.all(
    accessibleProjects.map(async (p) => {
      if (isAdmin) {
        levelByProject.set(p.id, "all");
        return;
      }
      const ctx = await getUserPermissionContext(user.id, p.id, user.role);
      const perms = ctx.permissions;
      let level: Level = ledTeamIds.length ? "team" : "self"; // trưởng nhóm (leaderId) luôn xem được nhóm mình
      if (ctx.isOwner || perms.includes("reports.view_accounts")) level = "all";
      else if (perms.includes("reports.view_all_teams")) level = ledTeamIds.length ? "team" : "all";
      else if (perms.includes("reports.view_own_team")) level = "team";
      levelByProject.set(p.id, level);
    })
  );
  const levels = Array.from(levelByProject.values());
  const topLevel: Level = isAdmin || levels.includes("all") ? "all" : levels.includes("team") ? "team" : "self";

  // Nhóm thuộc phạm vi 'team': nhóm làm leader; không có thì nhóm mình thuộc về
  const ownTeamIds = ledTeamIds.length ? ledTeamIds : me?.teamId ? [me.teamId] : [];
  // Thành viên của 1 nhóm = thành viên (User.teamId) + leader, loại trùng
  const membersOf = (t: (typeof allTeams)[number]) => {
    const map = new Map(t.members.map((m) => [m.id, m]));
    if (t.leader && !map.has(t.leader.id)) map.set(t.leader.id, t.leader);
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  };

  const maxScope: MaxScope =
    topLevel === "all"
      ? "all"
      : topLevel === "team" && ownTeamIds.length > 0
        ? ownTeamIds.length > 1
          ? "multi_team"
          : "one_team"
        : "self";
  const allowedTeamIds = maxScope === "all" ? allTeams.map((t) => t.id) : maxScope === "self" ? [] : ownTeamIds;
  const lockedTeamId = maxScope === "one_team" ? ownTeamIds[0] : null;
  const selectableTeams = allTeams
    .filter((t) => allowedTeamIds.includes(t.id))
    .map((t) => ({ id: t.id, name: t.name, code: t.code, color: t.color, leaderId: t.leaderId, members: membersOf(t) }));

  // Quyền thấy task theo người ở từng mức
  const ownTeamUsers = new Set<string>([user.id]);
  for (const t of allTeams) if (ownTeamIds.includes(t.id)) for (const m of membersOf(t)) ownTeamUsers.add(m.id);
  const projectsAt = (lv: Level) => accessibleProjects.filter((p) => levelByProject.get(p.id) === lv).map((p) => p.id);
  const visibility = [
    projectsAt("all").length ? { projectId: { in: projectsAt("all") } } : null,
    projectsAt("team").length
      ? { projectId: { in: projectsAt("team") }, assigneeId: { in: Array.from(ownTeamUsers) } }
      : null,
    projectsAt("self").length ? { projectId: { in: projectsAt("self") }, assigneeId: user.id } : null,
  ].filter((c): c is NonNullable<typeof c> => c !== null);

  // ---- Chọn dự án (1 hoặc nhiều) ----
  const requestedProjects = [...csv(sp.get("projectIds")), ...csv(sp.get("projectId"))];
  const selectedProjectIds = requestedProjects.filter((id) => accessibleProjects.some((p) => p.id === id));
  if (requestedProjects.length > 0 && selectedProjectIds.length === 0) {
    return NextResponse.json({ error: "Bạn không có quyền truy cập các dự án đã chọn" }, { status: 403 });
  }

  // ---- Phạm vi người ----
  const memberId = sp.get("memberId");
  const memberSel = memberId && memberId !== "ALL" ? memberId : null;
  let assigneeFilter: string | { in: string[] } | undefined;
  let selectedTeams: typeof selectableTeams = [];

  if (scope === "all") {
    if (maxScope !== "all") {
      return NextResponse.json({ error: "Bạn không có quyền xem toàn bộ nhân sự" }, { status: 403 });
    }
    assigneeFilter = memberSel ?? undefined;
  } else if (scope === "team") {
    if (maxScope === "self") {
      return NextResponse.json({ error: "Bạn không có quyền xem thống kê của nhóm" }, { status: 403 });
    }
    const requestedTeams = [...csv(sp.get("teamIds")), ...csv(sp.get("teamId"))];
    const valid = selectableTeams.filter((t) => requestedTeams.includes(t.id));
    if (lockedTeamId) selectedTeams = selectableTeams.filter((t) => t.id === lockedTeamId);
    else if (requestedTeams.length > 0 && valid.length === 0) {
      return NextResponse.json({ error: "Bạn không có quyền xem thống kê của nhóm này" }, { status: 403 });
    } else selectedTeams = valid.length > 0 ? valid : selectableTeams;
    const teamMemberIds = Array.from(new Set(selectedTeams.flatMap((t) => t.members.map((m) => m.id))));
    if (memberSel) {
      if (!teamMemberIds.includes(memberSel)) {
        return NextResponse.json({ error: "Thành viên không thuộc nhóm này" }, { status: 400 });
      }
      assigneeFilter = memberSel;
    } else {
      assigneeFilter = { in: teamMemberIds };
    }
  } else {
    // "me" — Cá nhân của tôi
    assigneeFilter = user.id;
  }

  const rawTasks = await prisma.task.findMany({
    where: {
      AND: [
        { OR: visibility.length ? visibility : [{ id: "__none__" }] },
        ...(assigneeFilter !== undefined ? [{ assigneeId: assigneeFilter }] : []),
        ...(selectedProjectIds.length ? [{ projectId: { in: selectedProjectIds } }] : []),
      ],
    },
    select: {
      id: true,
      number: true,
      title: true,
      type: true,
      status: true,
      priority: true,
      storyPoints: true,
      dueDate: true,
      completedAt: true,
      createdAt: true,
      updatedAt: true,
      assigneeId: true,
      assignee: { select: { id: true, name: true, avatarColor: true, team: { select: { id: true, name: true } } } },
      creator: { select: { id: true, name: true, avatarColor: true } },
      project: { select: { id: true, name: true, key: true } },
      sprint: { select: { id: true, name: true } },
      labels: { select: { label: { select: { name: true, color: true } } } },
    },
    orderBy: { updatedAt: "desc" },
  });

  const projects = accessibleProjects;
  const tasks = rawTasks;

  const fromMs = from.getTime();
  const toMs = to.getTime();
  const nowMs = now.getTime();
  const inRange = (d: Date | null) => !!d && d.getTime() >= fromMs && d.getTime() <= toMs;

  // ---- Chỉ số trong kỳ ----
  const assignedInPeriod = tasks.filter((t) => inRange(t.createdAt));
  const completedInPeriod = tasks.filter((t) => inRange(completionTime(t)));
  const completedWithDue = completedInPeriod.filter((t) => t.dueDate);
  const completedOnTime = completedWithDue.filter(
    (t) => completionTime(t)!.getTime() <= dueEnd(t.dueDate!)
  );
  const onTimeRate =
    completedWithDue.length > 0 ? Math.round((completedOnTime.length / completedWithDue.length) * 100) : null;
  const completedPoints = completedInPeriod.reduce((s, t) => s + (t.storyPoints ?? 0), 0);

  // ---- Ảnh chụp hiện tại (không phụ thuộc khoảng thời gian) ----
  const openTasks = tasks.filter((t) => OPEN_STATUSES.includes(t.status));
  const inProgress = tasks.filter((t) => t.status === "IN_PROGRESS" || t.status === "IN_REVIEW");
  const overdue = openTasks
    .filter((t) => t.dueDate && dueEnd(t.dueDate) < nowMs)
    .sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime());
  const upcoming = openTasks
    .filter((t) => {
      if (!t.dueDate) return false;
      const end = dueEnd(t.dueDate);
      return end >= nowMs && end <= nowMs + UPCOMING_DAYS * DAY_MS;
    })
    .sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime());

  // ---- Xu hướng theo ngày / tuần ----
  const rangeDays = Math.ceil((toMs - fromMs) / DAY_MS);
  const granularity: "day" | "week" = rangeDays <= DAILY_BUCKET_MAX_DAYS ? "day" : "week";

  // Khóa bucket: ngày địa phương, hoặc thứ Hai đầu tuần (địa phương) nếu gom theo tuần
  const bucketKey = (d: Date) => {
    const key = localDayKey(d);
    if (granularity === "day") return key;
    const local = new Date(`${key}T00:00:00Z`);
    const dow = (local.getUTCDay() + 6) % 7; // 0 = thứ Hai
    return new Date(local.getTime() - dow * DAY_MS).toISOString().slice(0, 10);
  };

  const trendMap = new Map<string, { bucket: string; completed: number; assigned: number; points: number }>();
  const stepMs = granularity === "day" ? DAY_MS : 7 * DAY_MS;
  for (let cursor = new Date(`${bucketKey(from)}T00:00:00Z`).getTime(); ; cursor += stepMs) {
    const key = new Date(cursor).toISOString().slice(0, 10);
    if (key > localDayKey(to)) break;
    trendMap.set(key, { bucket: key, completed: 0, assigned: 0, points: 0 });
  }
  for (const t of completedInPeriod) {
    const row = trendMap.get(bucketKey(completionTime(t)!));
    if (row) {
      row.completed += 1;
      row.points += t.storyPoints ?? 0;
    }
  }
  for (const t of assignedInPeriod) {
    const row = trendMap.get(bucketKey(t.createdAt));
    if (row) row.assigned += 1;
  }

  // ---- Phân bố: các task "liên quan tới kỳ" = tạo trước cuối kỳ và chưa xong trước đầu kỳ ----
  const scoped = tasks.filter((t) => {
    if (t.createdAt.getTime() > toMs) return false;
    const done = completionTime(t);
    return !done || done.getTime() >= fromMs;
  });

  const statusDist = ["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"].map((s) => ({
    status: s,
    count: scoped.filter((t) => t.status === s).length,
  }));
  const priorityDist = ["URGENT", "HIGH", "MEDIUM", "LOW"].map((p) => ({
    priority: p,
    count: scoped.filter((t) => t.priority === p).length,
  }));
  const projectDist = projects
    .map((p) => {
      const mine = scoped.filter((t) => t.project.id === p.id);
      return {
        projectId: p.id,
        name: p.name,
        key: p.key,
        total: mine.length,
        done: mine.filter((t) => t.status === "DONE").length,
        open: mine.filter((t) => t.status !== "DONE").length,
      };
    })
    .filter((p) => p.total > 0)
    .sort((a, b) => b.total - a.total);

  // ---- Chi tiết 1 chỉ số (modal / xuất Excel) ----
  const detail = sp.get("detail");
  if (detail) {
    const staticSets: Record<string, typeof tasks> = {
      assigned: assignedInPeriod,
      completed: completedInPeriod,
      inProgress,
      open: openTasks,
      overdue,
      upcoming,
      completedWithDue,
      onTime: completedOnTime,
      points: completedInPeriod,
      scoped,
    };
    const onTimeIds = new Set(completedOnTime.map((t) => t.id));
    const periodInfo = { from: from.toISOString(), to: to.toISOString(), defaultPeriod: false };

    let list: typeof tasks | null = null;
    let label = METRIC_LABELS[detail];
    // Danh sách task kèm các chỉ số mà task đó thuộc về (cho sheet xuất Excel)
    let tagged: Map<string, string[]> | null = null;

    if (detail === "export") {
      const map = new Map<string, (typeof tasks)[number]>();
      tagged = new Map();
      for (const key of ["assigned", "completed", "inProgress", "open", "overdue", "upcoming", "scoped"]) {
        for (const t of staticSets[key]) {
          map.set(t.id, t);
          const arr = tagged.get(t.id) ?? [];
          arr.push(METRIC_LABELS[key]);
          tagged.set(t.id, arr);
        }
      }
      list = tasks.filter((t) => map.has(t.id));
    } else if (Object.prototype.hasOwnProperty.call(staticSets, detail)) {
      list = staticSets[detail];
    } else if (detail.startsWith("status:")) {
      const v = detail.slice(7);
      if (STATUS_LABELS[v]) {
        list = scoped.filter((t) => t.status === v);
        label = `Trạng thái: ${STATUS_LABELS[v]}`;
      }
    } else if (detail.startsWith("priority:")) {
      const v = detail.slice(9);
      if (PRIORITY_LABELS[v]) {
        list = scoped.filter((t) => t.priority === v);
        label = `Độ ưu tiên: ${PRIORITY_LABELS[v]}`;
      }
    } else if (detail.startsWith("project:")) {
      const p = projects.find((x) => x.id === detail.slice(8));
      if (p) {
        list = scoped.filter((t) => t.project.id === p.id);
        label = `Dự án: ${p.name}`;
      }
    } else if (detail.startsWith("trend:")) {
      const [, kind, bucket] = detail.split(":");
      if ((kind === "assigned" || kind === "completed") && bucket && trendMap.has(bucket)) {
        list =
          kind === "assigned"
            ? assignedInPeriod.filter((t) => bucketKey(t.createdAt) === bucket)
            : completedInPeriod.filter((t) => bucketKey(completionTime(t)!) === bucket);
        label = `${kind === "assigned" ? "Được giao mới" : "Hoàn thành"} ${granularity === "week" ? "tuần từ " : "ngày "}${bucket
          .split("-")
          .reverse()
          .join("/")}`;
      }
    }
    if (!list) return NextResponse.json({ error: "metricKey không hợp lệ" }, { status: 400 });

    return NextResponse.json({
      metric: detail,
      label,
      period: periodInfo,
      total: list.length,
      truncated: list.length > DETAIL_LIMIT,
      points: list.reduce((s, t) => s + (t.storyPoints ?? 0), 0),
      tasks: list.slice(0, DETAIL_LIMIT).map((t) => {
        const done = completionTime(t);
        return {
          id: t.id,
          code: `${t.project.key}-${t.number}`,
          number: t.number,
          title: t.title,
          projectId: t.project.id,
          projectKey: t.project.key,
          projectName: t.project.name,
          status: t.status,
          priority: t.priority,
          type: t.type,
          assignee: t.assignee ? { id: t.assignee.id, name: t.assignee.name, avatarColor: t.assignee.avatarColor } : null,
          creator: t.creator,
          team: t.assignee?.team ?? null,
          sprint: t.sprint,
          storyPoints: t.storyPoints,
          createdAt: t.createdAt.toISOString(),
          dueDate: t.dueDate ? t.dueDate.toISOString() : null,
          completedAt: done ? done.toISOString() : null,
          isOverdue: t.status !== "DONE" && !!t.dueDate && dueEnd(t.dueDate) < nowMs,
          // Chỉ có ý nghĩa với task hoàn thành trong kỳ và có hạn
          onTime: t.dueDate && done && inRange(done) ? onTimeIds.has(t.id) : null,
          labels: t.labels.map((l) => l.label),
          metrics: tagged?.get(t.id),
        };
      }),
    });
  }

  // ---- So sánh theo thành viên (xem theo nhóm hoặc xem toàn bộ) ----
  const teamMembers = Array.from(new Map(selectedTeams.flatMap((t) => t.members).map((m) => [m.id, m])).values());
  const targetMembers =
    scope === "team"
      ? teamMembers.filter((m) => (memberSel ? m.id === memberSel : true))
      : scope === "all"
        ? allUsers.filter((m) => (memberSel ? m.id === memberSel : true))
        : [];

  const memberDist = targetMembers
    .map((m) => {
      const own = tasks.filter((t) => t.assigneeId === m.id);
      const done = own.filter((t) => inRange(completionTime(t)));
      const doneWithDue = done.filter((t) => t.dueDate);
      const onTime = doneWithDue.filter((t) => completionTime(t)!.getTime() <= dueEnd(t.dueDate!));
      return {
        userId: m.id,
        name: m.name,
        avatarColor: m.avatarColor,
        title: m.title,
        assigned: own.filter((t) => inRange(t.createdAt)).length,
        completed: done.length,
        completedPoints: done.reduce((s, t) => s + (t.storyPoints ?? 0), 0),
        inProgress: own.filter((t) => t.status === "IN_PROGRESS" || t.status === "IN_REVIEW").length,
        open: own.filter((t) => OPEN_STATUSES.includes(t.status)).length,
        overdue: overdue.filter((t) => t.assigneeId === m.id).length,
        onTimeRate: doneWithDue.length > 0 ? Math.round((onTime.length / doneWithDue.length) * 100) : null,
      };
    })
    .sort((a, b) => b.completed - a.completed || b.open - a.open);

  // Xem toàn bộ nhân sự (không lọc 1 người): thêm dòng task chưa gán / gán cho nhân sự đã nghỉ để tổng bảng khớp thẻ KPI
  if (scope === "all" && !memberSel) {
    const knownIds = new Set(targetMembers.map((m) => m.id));
    const isRest = (t: (typeof tasks)[number]) => !t.assigneeId || !knownIds.has(t.assigneeId);
    const rest = tasks.filter(isRest);
    if (rest.length > 0) {
      const done = rest.filter((t) => inRange(completionTime(t)));
      const doneWithDue = done.filter((t) => t.dueDate);
      const onTime = doneWithDue.filter((t) => completionTime(t)!.getTime() <= dueEnd(t.dueDate!));
      memberDist.push({
        userId: UNASSIGNED_ID,
        name: "Chưa gán / nhân sự đã nghỉ",
        avatarColor: "#CBCBCB",
        title: null,
        assigned: rest.filter((t) => inRange(t.createdAt)).length,
        completed: done.length,
        completedPoints: done.reduce((s, t) => s + (t.storyPoints ?? 0), 0),
        inProgress: rest.filter((t) => t.status === "IN_PROGRESS" || t.status === "IN_REVIEW").length,
        open: rest.filter((t) => OPEN_STATUSES.includes(t.status)).length,
        overdue: overdue.filter(isRest).length,
        onTimeRate: doneWithDue.length > 0 ? Math.round((onTime.length / doneWithDue.length) * 100) : null,
      });
    }
  }

  const toItem = (t: (typeof tasks)[number]) => ({
    id: t.id,
    number: t.number,
    title: t.title,
    status: t.status,
    priority: t.priority,
    storyPoints: t.storyPoints,
    dueDate: t.dueDate,
    project: t.project,
    assignee: t.assignee ? { id: t.assignee.id, name: t.assignee.name, avatarColor: t.assignee.avatarColor } : null,
  });

  return NextResponse.json({
    range: { from: from.toISOString(), to: to.toISOString(), granularity },
    scope,
    isAdmin,
    maxScope,
    lockedTeamId,
    filters: {
      scope,
      projectIds: selectedProjectIds,
      teamIds: selectedTeams.map((t) => t.id),
      // scope=me: bỏ qua memberId client gửi (luôn là chính người dùng)
      memberId: scope === "me" ? null : memberSel,
    },
    team: selectedTeams.length === 1 ? { id: selectedTeams[0].id, name: selectedTeams[0].name, code: selectedTeams[0].code, color: selectedTeams[0].color } : null,
    selectedTeams: selectedTeams.map((t) => ({ id: t.id, name: t.name })),
    teams: selectableTeams,
    allUsers: maxScope === "all" ? allUsers : [],
    memberDist,
    projects,
    summary: {
      assigned: assignedInPeriod.length,
      completed: completedInPeriod.length,
      completedPoints,
      completedWithDue: completedWithDue.length,
      completedOnTime: completedOnTime.length,
      onTimeRate,
      inProgress: inProgress.length,
      open: openTasks.length,
      overdue: overdue.length,
      upcoming: upcoming.length,
      scopedTotal: scoped.length,
    },
    trend: [...trendMap.values()],
    statusDist,
    priorityDist,
    projectDist,
    overdueTasks: overdue.slice(0, 50).map(toItem),
    upcomingTasks: upcoming.slice(0, 50).map(toItem),
  });
}
