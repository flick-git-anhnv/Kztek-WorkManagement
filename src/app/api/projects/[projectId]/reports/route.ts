import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { getUserPermissionContext } from "@/lib/permissions-server";

/**
 * GET /api/projects/[projectId]/reports
 *
 * ===== CONTRACT (cho UI) =====
 * Query (tất cả tùy chọn):
 *   projectIds  CSV id dự án cần thống kê. Server chỉ giữ các dự án user là thành viên/chủ dự án (ADMIN hệ thống: mọi dự án)
 *               và có quyền reports.view_overview. Mặc định = [projectId] hiện tại. Dự án ở path không bắt buộc nằm trong
 *               danh sách chọn; chỉ 403 khi user không có quyền với dự án nào được chọn.
 *   teamIds     CSV id nhóm. Bị server ép theo quyền (xem "Quyền" bên dưới) — id ngoài phạm vi bị bỏ qua.
 *   userIds     CSV id người nhận việc (assignee). Giao với phạm vi cho phép; nếu có cả teamIds thì phải thuộc các nhóm đó.
 *   from, to    Kỳ thống kê, dạng YYYY-MM-DD (hoặc ISO). `to` là cuối ngày (bao gồm). Múi giờ UTC.
 *               MẶC ĐỊNH nếu thiếu: 30 ngày gần nhất (hôm nay - 29 ngày .. hôm nay). Chỉ có from: to = hết ngày thứ 30.
 *               Tối đa 366 ngày. from > to sẽ bị hoán đổi. Ngày không hợp lệ (vd 2026-02-29) coi như không truyền.
 *   detail      metricKey (khóa lạ -> 400) -> trả DANH SÁCH TASK CHI TIẾT của chỉ số đó (dùng cho modal), thay cho payload tổng hợp:
 *               { metric, label, period, total, truncated, tasks: TaskDetail[] }   (tối đa 2000 task)
 *               Các metricKey: created | completed | overdue | open | inProgress | inReview | todo | backlog | unassigned | all
 *               (các tham số projectIds/teamIds/userIds/from/to giữ nguyên như request tổng hợp).
 *
 * Response tổng hợp:
 *   scope            'multi_team' | 'one_team' | 'self'
 *                    multi_team: chọn được nhiều nhóm (reports.view_accounts cũ / ADMIN / Owner dự án: tất cả nhóm;
 *                                reports.view_all_teams: chỉ các nhóm mình làm leader nếu leader >=1 nhóm, không thì tất cả;
 *                                hoặc người phụ trách >1 nhóm với reports.view_own_team — chỉ chọn trong các nhóm mình phụ trách).
 *                    one_team  : khóa 1 nhóm (reports.view_own_team), vẫn chọn được từng thành viên trong nhóm.
 *                    self      : chỉ có reports.view_overview -> chỉ thấy task của chính mình.
 *   lockedTeamId     string | null — nhóm bị khóa khi scope = 'one_team' (UI không cho đổi nhóm).
 *   filters          { projectIds, teamIds, userIds, from, to (ISO), defaultPeriod: boolean } — bộ lọc server đã áp dụng thực tế.
 *   options          { projects: [{id,key,name}], teams: [{id,name,code,color,leaderId,memberCount}],
 *                      users: [{id,name,email,avatarColor,title,teamId}] }   — danh sách được phép chọn (đã ép quyền).
 *   metrics          { [metricKey]: { count, points } } cho các key ở trên (created/completed theo kỳ; overdue/open/... theo hiện tại).
 *   timeline         [{ date, created, completed, completedPoints }] theo từng ngày trong kỳ.
 *   accountReports   như cũ (+ team, + period: { created, completed, completedPoints }), mỗi người 1 phần tử.
 *   Giữ nguyên các trường cũ: burndown, burndownSprint, velocity, workload, priorityDist, summary, currentRole.
 *
 * TaskDetail: { id, code ("KEY-12"), number, title, projectId, projectKey, projectName, status, priority, type,
 *               assignee:{id,name,avatarColor}|null, creator:{id,name,avatarColor}, team:{id,name}|null (nhóm của người nhận),
 *               sprint:{id,name}|null, storyPoints, createdAt, dueDate, completedAt, isOverdue, labels:[{name,color}] }
 *
 * Quyền (server ép theo từng dự án, không tin client):
 *   - Không có reports.view_overview trong dự án -> dự án đó bị loại (dự án hiện tại không có -> 403).
 *   - 'all'  : ADMIN/Owner dự án, reports.view_accounts (quyền cũ giữ hành vi xem mọi tài khoản), hoặc
 *              reports.view_all_teams khi user không làm leader nhóm nào.
 *   - 'team' : reports.view_own_team, hoặc reports.view_all_teams khi user làm leader >=1 nhóm — nhóm = các nhóm user làm leader,
 *              nếu không có thì nhóm user thuộc về (User.teamId). Không có nhóm nào -> chỉ thấy chính mình.
 *   - 'self' : chỉ reports.view_overview.
 *   Task được tính theo assignee (người nhận); task chưa gán chỉ xuất hiện ở phạm vi 'all' khi không lọc nhóm/người.
 */

const METRICS = {
  created: "Tạo trong kỳ",
  completed: "Hoàn thành trong kỳ",
  overdue: "Quá hạn",
  open: "Chưa hoàn thành",
  inProgress: "Đang làm",
  inReview: "Đang review",
  todo: "Cần làm",
  backlog: "Backlog",
  unassigned: "Chưa gán người nhận",
  all: "Tất cả task trong phạm vi",
} as const;
type MetricKey = keyof typeof METRICS;

const DAY = 86400000;
const DETAIL_LIMIT = 2000;
const openStatuses = ["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW"];

function dayKey(d: Date) {
  return d.toISOString().slice(0, 10);
}

function csv(v: string | null): string[] {
  return v ? Array.from(new Set(v.split(",").map((s) => s.trim()).filter(Boolean))) : [];
}

// Trả về đầu ngày (UTC) của giá trị; ngày không hợp lệ (vd 2026-02-29) -> null
function parseDay(v: string | null): Date | null {
  if (!v) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(v);
  const d = dateOnly ? new Date(`${v}T00:00:00.000Z`) : new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  if (dateOnly && dayKey(d) !== v) return null;
  return new Date(`${dayKey(d)}T00:00:00.000Z`);
}

type Level = "all" | "team" | "self";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  let user: Awaited<ReturnType<typeof requireUser>>;
  try {
    user = await requireUser();
  } catch (err: unknown) {
    if (err instanceof Response && err.status === 401) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    throw err;
  }
  const { projectId } = await params;
  const sp = req.nextUrl.searchParams;
  const now = new Date();

  // ---- Dự án user được phép ----
  const isGlobalAdmin = user.role?.toUpperCase() === "ADMIN";
  const accessible = await prisma.project.findMany({
    where: isGlobalAdmin
      ? {}
      : { OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }] },
    select: { id: true, key: true, name: true },
    orderBy: { name: "asc" },
  });
  if (!accessible.some((p) => p.id === projectId)) {
    return NextResponse.json({ error: "Không có quyền truy cập" }, { status: 403 });
  }

  const requestedProjects = csv(sp.get("projectIds"));
  const selectedIds = (requestedProjects.length ? requestedProjects : [projectId]).filter((id) =>
    accessible.some((p) => p.id === id)
  );
  if (!selectedIds.length) selectedIds.push(projectId);

  // ---- Nhóm user thuộc/phụ trách (cần để xác định mức quyền view_all_teams) ----
  const [teams, me] = await Promise.all([
    prisma.team.findMany({
      select: {
        id: true, name: true, code: true, color: true, leaderId: true,
        members: { select: { id: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.user.findUnique({ where: { id: user.id }, select: { teamId: true } }),
  ]);
  const ledTeamIds = teams.filter((t) => t.leaderId === user.id).map((t) => t.id);

  // ---- Mức quyền theo từng dự án ----
  const levelByProject = new Map<string, Level>();
  let currentRole = "";
  await Promise.all(
    Array.from(new Set([...selectedIds, projectId])).map(async (pid) => {
      const ctx = await getUserPermissionContext(user.id, pid, user.role);
      if (pid === projectId) currentRole = ctx.projectRole ?? ctx.role;
      if (!selectedIds.includes(pid)) return;
      const p = ctx.permissions;
      if (!ctx.isAdmin && !ctx.isOwner && !p.includes("reports.view_overview")) return;
      let level: Level = "self";
      if (ctx.isAdmin || ctx.isOwner || p.includes("reports.view_accounts")) level = "all";
      // view_all_teams: người phụ trách >= 1 nhóm chỉ thấy các nhóm mình làm leader; không phụ trách nhóm nào thì thấy tất cả
      else if (p.includes("reports.view_all_teams")) level = ledTeamIds.length ? "team" : "all";
      else if (p.includes("reports.view_own_team")) level = "team";
      levelByProject.set(pid, level);
    })
  );
  // Chỉ 403 khi không có quyền với dự án nào trong tập được chọn
  const projectIds = selectedIds.filter((id) => levelByProject.has(id));
  if (!projectIds.length) {
    return NextResponse.json({ error: "Bạn không có quyền xem báo cáo" }, { status: 403 });
  }
  const levels = Array.from(levelByProject.values());
  const topLevel: Level = levels.includes("all") ? "all" : levels.includes("team") ? "team" : "self";
  const projectsByLevel = (lv: Level) => projectIds.filter((id) => levelByProject.get(id) === lv);

  // ---- Thành viên ----
  const memberRows = await prisma.projectMember.findMany({
    where: { projectId: { in: projectIds } },
    include: { user: { select: { id: true, name: true, email: true, avatarColor: true, title: true, teamId: true } } },
    orderBy: { role: "asc" },
  });

  // userIds thuộc mỗi nhóm = thành viên (User.teamId) + leader của nhóm
  const teamUsers = new Map<string, Set<string>>();
  for (const t of teams) {
    const s = new Set(t.members.map((m) => m.id));
    if (t.leaderId) s.add(t.leaderId);
    teamUsers.set(t.id, s);
  }

  // Nhóm user được phép xem khi ở mức 'team': nhóm làm leader, nếu không có thì nhóm mình thuộc về
  const ownTeamIds = ledTeamIds.length ? ledTeamIds : me?.teamId ? [me.teamId] : [];
  // Người dùng thuộc các nhóm được phép; không thuộc/không lead nhóm nào -> chỉ thấy chính mình
  const ownTeamUsers = ownTeamIds.length
    ? new Set(ownTeamIds.flatMap((id) => Array.from(teamUsers.get(id) ?? [])))
    : new Set([user.id]);
  const allowedTeamIds = topLevel === "all" ? teams.map((t) => t.id) : topLevel === "team" ? ownTeamIds : [];

  const scope: "multi_team" | "one_team" | "self" =
    topLevel === "all" ? "multi_team" : topLevel === "team" && ownTeamIds.length > 0 ? (ownTeamIds.length > 1 ? "multi_team" : "one_team") : "self";
  const lockedTeamId = scope === "one_team" ? ownTeamIds[0] : null;

  // Bộ lọc client, được ép lại theo phạm vi cho phép
  let reqTeamIds = csv(sp.get("teamIds")).filter((id) => allowedTeamIds.includes(id));
  if (lockedTeamId) reqTeamIds = [lockedTeamId];
  else if (topLevel === "team" && !reqTeamIds.length) reqTeamIds = ownTeamIds;
  const teamScopeUsers: Set<string> | null = reqTeamIds.length
    ? new Set(reqTeamIds.flatMap((id) => Array.from(teamUsers.get(id) ?? [])))
    : null;

  // Thành viên được phép chọn
  const allowedUserSet: Set<string> | null =
    topLevel === "all"
      ? null
      : topLevel === "team"
        ? ownTeamUsers
        : new Set([user.id]);
  const seenUsers = new Set<string>();
  const selectableUsers = memberRows
    .map((m) => m.user)
    .filter((u) => {
      if (seenUsers.has(u.id)) return false;
      seenUsers.add(u.id);
      return !allowedUserSet || allowedUserSet.has(u.id);
    });
  const roleByUser = new Map<string, string>();
  for (const m of memberRows) if (!roleByUser.has(m.userId)) roleByUser.set(m.userId, m.role);

  // reqUsers = giao của userIds và nhóm; null = không lọc người
  const reqUserIds = csv(sp.get("userIds")).filter((id) => selectableUsers.some((u) => u.id === id));
  let reqUsers: string[] | null = null;
  if (reqUserIds.length) reqUsers = teamScopeUsers ? reqUserIds.filter((id) => teamScopeUsers.has(id)) : reqUserIds;
  else if (teamScopeUsers) reqUsers = Array.from(teamScopeUsers);

  // ---- Kỳ thống kê ----
  let fromDay = parseDay(sp.get("from"));
  let toDay = parseDay(sp.get("to"));
  const defaultPeriod = !fromDay && !toDay;
  // Hoán đổi trên đầu ngày trước khi đặt biên đầu/cuối ngày
  if (fromDay && toDay && fromDay > toDay) [fromDay, toDay] = [toDay, fromDay];
  let from: Date;
  let to: Date;
  if (defaultPeriod) {
    to = new Date(now.getTime());
    from = new Date(new Date(dayKey(now) + "T00:00:00.000Z").getTime() - 29 * DAY);
  } else if (fromDay && toDay) {
    from = fromDay;
    to = new Date(toDay.getTime() + DAY - 1);
  } else if (fromDay) {
    from = fromDay;
    to = new Date(fromDay.getTime() + 30 * DAY - 1); // hết ngày thứ 30
  } else {
    to = new Date((toDay as Date).getTime() + DAY - 1);
    from = new Date((toDay as Date).getTime() - 29 * DAY);
  }
  // Tối đa 366 ngày (366 điểm timeline): from >= đầu ngày của (cuối ngày `to` - 366 ngày + 1ms)
  const earliest = new Date(dayKey(new Date(to.getTime() - 365 * DAY)) + "T00:00:00.000Z");
  if (from < earliest) from = earliest;

  // ---- Truy vấn task, ép phạm vi theo từng dự án ----
  const userWhere = (allowed: Set<string> | null) => {
    // Task chưa gán chỉ thấy ở mức 'all' khi không lọc người
    if (!allowed && !reqUsers) return {};
    const ids = reqUsers ? (allowed ? reqUsers.filter((id) => allowed.has(id)) : reqUsers) : Array.from(allowed!);
    return { assigneeId: { in: ids } };
  };
  const orClauses = [];
  if (projectsByLevel("all").length) orClauses.push({ projectId: { in: projectsByLevel("all") }, ...userWhere(null) });
  if (projectsByLevel("team").length) {
    orClauses.push({
      projectId: { in: projectsByLevel("team") },
      ...userWhere(ownTeamUsers),
    });
  }
  if (projectsByLevel("self").length) {
    orClauses.push({
      projectId: { in: projectsByLevel("self") },
      assigneeId: reqUsers && !reqUsers.includes(user.id) ? "__none__" : user.id,
    });
  }

  const teamOfUser = new Map<string, { id: string; name: string }>();
  for (const t of teams) for (const uid of t.members) teamOfUser.set(uid.id, { id: t.id, name: t.name });

  const [sprints, rawTasks] = await Promise.all([
    prisma.sprint.findMany({ where: { projectId: { in: projectIds } }, orderBy: { createdAt: "asc" } }),
    prisma.task.findMany({
      where: { OR: orClauses },
      select: {
        id: true, number: true, title: true, type: true, storyPoints: true, status: true, priority: true,
        assigneeId: true, sprintId: true, projectId: true, dueDate: true, createdAt: true, updatedAt: true, completedAt: true,
        project: { select: { key: true, name: true } },
        assignee: { select: { id: true, name: true, avatarColor: true } },
        creator: { select: { id: true, name: true, avatarColor: true } },
        sprint: { select: { id: true, name: true } },
        labels: { select: { label: { select: { name: true, color: true } } } },
      },
      orderBy: { updatedAt: "desc" },
    }),
  ]);
  const tasks = rawTasks;

  const isOverdue = (t: (typeof tasks)[number]) =>
    t.status !== "DONE" && !!t.dueDate && t.dueDate.getTime() < now.getTime();
  const inPeriod = (d: Date | null) => !!d && d >= (from as Date) && d <= (to as Date);

  const matchers: Record<MetricKey, (t: (typeof tasks)[number]) => boolean> = {
    created: (t) => inPeriod(t.createdAt),
    completed: (t) => inPeriod(t.completedAt),
    overdue: isOverdue,
    open: (t) => openStatuses.includes(t.status),
    inProgress: (t) => t.status === "IN_PROGRESS",
    inReview: (t) => t.status === "IN_REVIEW",
    todo: (t) => t.status === "TODO",
    backlog: (t) => t.status === "BACKLOG",
    unassigned: (t) => !t.assigneeId && t.status !== "DONE",
    all: () => true,
  };

  const periodInfo = { from: from.toISOString(), to: to.toISOString(), defaultPeriod };

  // ---- Chi tiết 1 chỉ số (modal) ----
  const detail = sp.get("detail");
  if (detail) {
    if (!Object.prototype.hasOwnProperty.call(METRICS, detail)) {
      return NextResponse.json({ error: "metricKey không hợp lệ" }, { status: 400 });
    }
    const key = detail as MetricKey;
    const list = tasks.filter(matchers[key]);
    return NextResponse.json({
      metric: key,
      label: METRICS[key],
      period: periodInfo,
      total: list.length,
      truncated: list.length > DETAIL_LIMIT,
      tasks: list.slice(0, DETAIL_LIMIT).map((t) => ({
        id: t.id,
        code: `${t.project.key}-${t.number}`,
        number: t.number,
        title: t.title,
        projectId: t.projectId,
        projectKey: t.project.key,
        projectName: t.project.name,
        status: t.status,
        priority: t.priority,
        type: t.type,
        assignee: t.assignee,
        creator: t.creator,
        team: t.assigneeId ? teamOfUser.get(t.assigneeId) ?? null : null,
        sprint: t.sprint,
        storyPoints: t.storyPoints,
        createdAt: t.createdAt,
        dueDate: t.dueDate,
        completedAt: t.completedAt,
        isOverdue: isOverdue(t),
        labels: t.labels.map((l) => l.label),
      })),
    });
  }

  const sumPoints = (list: typeof tasks) => list.reduce((s, t) => s + (t.storyPoints ?? 0), 0);

  // ---- Chỉ số theo kỳ ----
  const metrics = Object.fromEntries(
    (Object.keys(METRICS) as MetricKey[]).map((k) => {
      const list = tasks.filter(matchers[k]);
      return [k, { count: list.length, points: sumPoints(list) }];
    })
  ) as Record<MetricKey, { count: number; points: number }>;

  const timelineMap = new Map<string, { date: string; created: number; completed: number; completedPoints: number }>();
  for (let t = new Date(dayKey(from) + "T00:00:00.000Z").getTime(); t <= to.getTime(); t += DAY) {
    const k = dayKey(new Date(t));
    timelineMap.set(k, { date: k, created: 0, completed: 0, completedPoints: 0 });
  }
  for (const t of tasks) {
    if (inPeriod(t.createdAt)) {
      const e = timelineMap.get(dayKey(t.createdAt));
      if (e) e.created += 1;
    }
    if (t.completedAt && inPeriod(t.completedAt)) {
      const e = timelineMap.get(dayKey(t.completedAt));
      if (e) {
        e.completed += 1;
        e.completedPoints += t.storyPoints ?? 0;
      }
    }
  }
  const timeline = Array.from(timelineMap.values());

  // ---- Burndown: sprint ACTIVE của dự án hiện tại, rồi dự án khác, rồi sprint gần nhất có ngày ----
  const activeSprint =
    sprints.find((s) => s.status === "ACTIVE" && s.projectId === projectId) ??
    sprints.find((s) => s.status === "ACTIVE") ??
    [...sprints].reverse().find((s) => s.startDate && s.endDate);

  let burndown: { date: string; ideal: number; actual: number | null }[] = [];
  let burndownSprint = null as null | { id: string; name: string; totalPoints: number };

  if (activeSprint?.startDate && activeSprint?.endDate) {
    const sprintTasks = tasks.filter((t) => t.sprintId === activeSprint.id);
    const totalPoints = sumPoints(sprintTasks);
    const start = new Date(activeSprint.startDate);
    const end = new Date(activeSprint.endDate);
    const totalDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY));

    const completedByDay = new Map<string, number>();
    for (const t of sprintTasks) {
      if (t.completedAt) {
        const k = dayKey(t.completedAt);
        completedByDay.set(k, (completedByDay.get(k) ?? 0) + (t.storyPoints ?? 0));
      }
    }

    let remaining = totalPoints;
    const series: { date: string; ideal: number; actual: number | null }[] = [];
    for (let i = 0; i <= totalDays; i++) {
      const d = new Date(start.getTime() + i * DAY);
      const k = dayKey(d);
      const ideal = Math.max(0, totalPoints - (totalPoints / totalDays) * i);
      let actual: number | null = null;
      if (d <= now) {
        remaining -= completedByDay.get(k) ?? 0;
        actual = Math.max(0, remaining);
      }
      series.push({ date: k, ideal: Math.round(ideal * 10) / 10, actual });
    }
    burndown = series;
    burndownSprint = { id: activeSprint.id, name: activeSprint.name, totalPoints };
  }

  // ---- Velocity qua các sprint (nhiều dự án: thêm tiền tố key dự án) ----
  const keyOf = new Map(accessible.map((p) => [p.id, p.key]));
  const velocity = sprints
    .filter((s) => s.startDate)
    .map((s) => {
      const sprintTasks = tasks.filter((t) => t.sprintId === s.id);
      return {
        name: projectIds.length > 1 ? `[${keyOf.get(s.projectId)}] ${s.name}` : s.name,
        committed: sumPoints(sprintTasks),
        completed: sumPoints(sprintTasks.filter((t) => t.status === "DONE")),
        status: s.status,
      };
    });

  // ---- Người hiển thị trong workload / accountReports ----
  const shownUsers = reqUsers ? selectableUsers.filter((u) => reqUsers!.includes(u.id)) : selectableUsers;

  const workload = shownUsers.map((u) => {
    const mine = tasks.filter((t) => t.assigneeId === u.id && openStatuses.includes(t.status));
    return {
      userId: u.id,
      name: u.name,
      avatarColor: u.avatarColor,
      title: u.title,
      taskCount: mine.length,
      points: sumPoints(mine),
      urgent: mine.filter((t) => t.priority === "URGENT").length,
    };
  });

  const priorityDist = ["URGENT", "HIGH", "MEDIUM", "LOW"].map((p) => ({
    priority: p,
    count: tasks.filter((t) => t.priority === p && openStatuses.includes(t.status)).length,
  }));

  const accountReports = shownUsers.map((u) => {
    const myTasks = tasks.filter((t) => t.assigneeId === u.id);
    const by = (s: string) => myTasks.filter((t) => t.status === s);
    const doneTasks = by("DONE");
    const overdueTasks = myTasks.filter(isOverdue);
    const totalPoints = sumPoints(myTasks);
    const donePoints = sumPoints(doneTasks);
    const completedInPeriod = myTasks.filter((t) => inPeriod(t.completedAt));

    return {
      userId: u.id,
      name: u.name,
      email: u.email,
      avatarColor: u.avatarColor,
      title: u.title,
      role: roleByUser.get(u.id) ?? "MEMBER",
      team: teamOfUser.get(u.id) ?? null,
      summary: {
        totalAssigned: myTasks.length,
        done: doneTasks.length,
        inProgress: by("IN_PROGRESS").length,
        inReview: by("IN_REVIEW").length,
        todo: by("TODO").length,
        backlog: by("BACKLOG").length,
        overdueCount: overdueTasks.length,
        totalPoints,
        donePoints,
        remainingPoints: totalPoints - donePoints,
        completionRate: myTasks.length > 0 ? Math.round((doneTasks.length / myTasks.length) * 100) : 0,
        pointsRate: totalPoints > 0 ? Math.round((donePoints / totalPoints) * 100) : 0,
      },
      period: {
        created: myTasks.filter((t) => inPeriod(t.createdAt)).length,
        completed: completedInPeriod.length,
        completedPoints: sumPoints(completedInPeriod),
      },
      priorityBreakdown: {
        URGENT: myTasks.filter((t) => t.priority === "URGENT").length,
        HIGH: myTasks.filter((t) => t.priority === "HIGH").length,
        MEDIUM: myTasks.filter((t) => t.priority === "MEDIUM").length,
        LOW: myTasks.filter((t) => t.priority === "LOW").length,
      },
      statusBreakdown: {
        BACKLOG: by("BACKLOG").length,
        TODO: by("TODO").length,
        IN_PROGRESS: by("IN_PROGRESS").length,
        IN_REVIEW: by("IN_REVIEW").length,
        DONE: doneTasks.length,
      },
      overdueTasks: overdueTasks.map((t) => ({
        id: t.id,
        number: t.number,
        title: t.title,
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate,
        storyPoints: t.storyPoints,
      })),
      recentTasks: myTasks.slice(0, 6).map((t) => ({
        id: t.id,
        number: t.number,
        title: t.title,
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate,
        storyPoints: t.storyPoints,
        updatedAt: t.updatedAt,
      })),
    };
  });

  const done = tasks.filter((t) => t.status === "DONE");
  const summary = {
    total: tasks.length,
    done: done.length,
    inProgress: metrics.inProgress.count,
    inReview: metrics.inReview.count,
    todo: metrics.todo.count,
    backlog: metrics.backlog.count,
    overdue: metrics.overdue.count,
    totalPoints: sumPoints(tasks),
    donePoints: sumPoints(done),
    openPoints: metrics.open.points,
  };

  // Nhóm cho phép chọn: ở mức 'self' không có nhóm nào
  const optionTeams = teams
    .filter((t) => allowedTeamIds.includes(t.id))
    .map((t) => ({
      id: t.id,
      name: t.name,
      code: t.code,
      color: t.color,
      leaderId: t.leaderId,
      memberCount: teamUsers.get(t.id)?.size ?? 0,
    }));

  return NextResponse.json({
    scope,
    lockedTeamId,
    filters: {
      projectIds,
      teamIds: reqTeamIds,
      userIds: reqUserIds,
      ...periodInfo,
    },
    options: {
      projects: accessible,
      teams: optionTeams,
      users: selectableUsers.map((u) => ({
        id: u.id, name: u.name, email: u.email, avatarColor: u.avatarColor, title: u.title, teamId: u.teamId,
      })),
    },
    metrics,
    timeline,
    burndown,
    burndownSprint,
    velocity,
    workload,
    priorityDist,
    accountReports,
    summary,
    currentRole,
  });
}
