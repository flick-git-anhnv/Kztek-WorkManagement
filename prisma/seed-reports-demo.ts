import "./load-env";
import { prisma } from "../src/lib/prisma";
import { scryptSync, randomBytes } from "crypto";
import { DEFAULT_ROLE_PRESETS } from "../src/lib/permissions";

// Dữ liệu mẫu riêng cho trang Báo cáo & Thống kê (nhóm / nhiều dự án / phân quyền theo nhóm).
// Idempotent: tìm theo email / code / key / marker trong mô tả task, chỉ tạo phần còn thiếu, KHÔNG xóa hay sửa dữ liệu thật.
// Chạy: npm run seed:reports-demo   (cần DATABASE_URL, đã `prisma db push`)

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

// Chặn chạy nhầm trên production (tạo tài khoản mật khẩu cố định)
if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "1") {
  console.error("Từ chối chạy seed demo trên production (tạo tài khoản mật khẩu cố định). Đặt ALLOW_DEMO_SEED=1 nếu thực sự muốn chạy.");
  process.exit(1);
}

const PASSWORD = "Demo@123";
const EMAIL_DOMAIN = "demo-reports.local";
const MARKER = "[seed:reports-demo]";
const MARKER_MB = "[seed:reports-demo:mb]"; // marker riêng cho task nhóm Mobile (thêm sau, idempotent độc lập)
const DAY = 86400000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

// Bộ sinh số giả ngẫu nhiên cố định để dữ liệu giống nhau giữa các lần chạy
let seedState = 20260101;
const rnd = () => {
  seedState = (seedState * 1664525 + 1013904223) % 4294967296;
  return seedState / 4294967296;
};
const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];

type DemoUser = { key: string; name: string; title: string; color: string; team?: string; projectRole: string };

const USERS: DemoUser[] = [
  { key: "pm", name: "Demo PM", title: "Project Manager", color: "#251C53", projectRole: "OWNER" },
  { key: "dept", name: "Demo Trưởng bộ phận", title: "Trưởng bộ phận (phụ trách 2 nhóm)", color: "#F05922", team: "BE", projectRole: "DEPT_LEAD" },
  { key: "lead", name: "Demo Trưởng nhóm QA", title: "Trưởng nhóm QA (phụ trách 1 nhóm)", color: "#4A3F8C", team: "QA", projectRole: "TEAM_LEAD" },
  { key: "be1", name: "Demo Backend 1", title: "Backend Engineer", color: "#4A3F8C", team: "BE", projectRole: "MEMBER" },
  { key: "be2", name: "Demo Backend 2", title: "Backend Engineer", color: "#B8B3D6", team: "BE", projectRole: "MEMBER" },
  { key: "be3", name: "Demo Backend 3", title: "Backend Engineer", color: "#FFAA80", team: "BE", projectRole: "MEMBER" },
  { key: "fe1", name: "Demo Frontend 1", title: "Frontend Engineer", color: "#4A3F8C", team: "FE", projectRole: "MEMBER" },
  { key: "fe2", name: "Demo Frontend 2", title: "Frontend Engineer", color: "#B8B3D6", team: "FE", projectRole: "MEMBER" },
  { key: "fe3", name: "Demo Frontend 3", title: "Frontend Engineer", color: "#FFAA80", team: "FE", projectRole: "MEMBER" },
  { key: "qa1", name: "Demo QA 1", title: "QA Engineer", color: "#4A3F8C", team: "QA", projectRole: "MEMBER" },
  { key: "qa2", name: "Demo QA 2", title: "QA Engineer", color: "#B8B3D6", team: "QA", projectRole: "MEMBER" },
  { key: "lead2", name: "Demo Trưởng nhóm Mobile", title: "Trưởng nhóm Mobile (phụ trách 1 nhóm)", color: "#251C53", team: "MB", projectRole: "TEAM_LEAD" },
  { key: "mb1", name: "Demo Mobile 1", title: "Mobile Engineer", color: "#4A3F8C", team: "MB", projectRole: "MEMBER" },
  { key: "mb2", name: "Demo Mobile 2", title: "Mobile Engineer", color: "#B8B3D6", team: "MB", projectRole: "MEMBER" },
  { key: "mb3", name: "Demo Mobile 3", title: "Mobile Engineer", color: "#FFAA80", team: "MB", projectRole: "MEMBER" },
  { key: "mb4", name: "Demo Mobile 4", title: "Mobile Engineer", color: "#F05922", team: "MB", projectRole: "MEMBER" },
];

const TEAMS = [
  { code: "BE", name: "Demo - Nhóm Backend", color: "#251C53", leader: "dept" },
  { code: "FE", name: "Demo - Nhóm Frontend", color: "#4A3F8C", leader: "dept" },
  { code: "QA", name: "Demo - Nhóm QA", color: "#F05922", leader: "lead" },
  { code: "MB", name: "Demo - Nhóm Mobile", color: "#4A3F8C", leader: "lead2" },
];

// Nhóm Mobile: leader + 4 thành viên, có task ở các dự án này
const MB_KEYS = ["lead2", "mb1", "mb2", "mb3", "mb4"];
const MB_PROJECTS = ["RPA", "RPB"];
const MB_TASKS_PER_PROJECT = 9;

const PROJECTS = [
  { key: "RPA", name: "Demo Web Portal", members: USERS.map((u) => u.key) },
  { key: "RPB", name: "Demo Mobile App", members: USERS.map((u) => u.key) },
  { key: "RPC", name: "Demo Hạ tầng", members: ["pm", "dept", "be1", "be2", "fe1", "qa1"] },
];

const LABELS = [
  { name: "frontend", color: "#4A3F8C" },
  { name: "backend", color: "#251C53" },
  { name: "bug", color: "#F05922" },
  { name: "infra", color: "#CBCBCB" },
];

const TITLES = [
  "Tối ưu truy vấn danh sách", "Màn hình đăng nhập", "API xuất báo cáo", "Sửa lỗi phân trang", "Tích hợp thông báo",
  "Kiểm thử hồi quy", "Cấu hình CI/CD", "Dọn dẹp module cũ", "Form tạo mới", "Cache dữ liệu danh mục",
  "Phân quyền theo vai trò", "Chuẩn hóa validate", "Dashboard tổng quan", "Import dữ liệu CSV", "Giám sát hiệu năng",
];
const STATUSES = ["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW", "DONE", "DONE", "DONE"];
const PRIORITIES = ["LOW", "MEDIUM", "MEDIUM", "HIGH", "URGENT"];
const TYPES = ["TASK", "TASK", "STORY", "BUG"];
const POINTS = [1, 2, 3, 5, 8];

async function main() {
  const passwordHash = hashPassword(PASSWORD);

  // Role dùng cho vai trò dự án của người phụ trách (tạo nếu chưa có, không ghi đè role đã chỉnh)
  for (const key of ["TEAM_LEAD", "DEPT_LEAD"]) {
    const preset = DEFAULT_ROLE_PRESETS.find((p) => p.key === key)!;
    const existing = await prisma.roleDefinition.findUnique({ where: { key } });
    if (!existing) {
      await prisma.roleDefinition.create({
        data: {
          key,
          name: preset.name,
          description: preset.description,
          color: preset.color,
          isSystem: preset.isSystem,
          permissions: JSON.stringify(preset.permissions),
        },
      });
    }
  }

  // Người dùng
  const userId: Record<string, string> = {};
  for (const u of USERS) {
    const email = `${u.key}@${EMAIL_DOMAIN}`;
    const row =
      (await prisma.user.findUnique({ where: { email } })) ??
      (await prisma.user.create({
        data: { name: u.name, email, passwordHash, avatarColor: u.color, title: u.title, role: "MEMBER" },
      }));
    userId[u.key] = row.id;
  }

  // Nhóm + leader, gán thành viên
  const teamId: Record<string, string> = {};
  for (const t of TEAMS) {
    const row =
      (await prisma.team.findUnique({ where: { code: t.code } })) ??
      (await prisma.team.findUnique({ where: { name: t.name } })) ??
      (await prisma.team.create({
        data: { code: t.code, name: t.name, color: t.color, leaderId: userId[t.leader], description: "Nhóm dữ liệu mẫu báo cáo" },
      }));
    teamId[t.code] = row.id;
  }
  for (const u of USERS) {
    if (u.team) await prisma.user.update({ where: { id: userId[u.key] }, data: { teamId: teamId[u.team] } });
  }

  // Dự án, thành viên, nhãn, sprint, task
  let created = 0;
  for (const p of PROJECTS) {
    const project =
      (await prisma.project.findUnique({ where: { key: p.key } })) ??
      (await prisma.project.create({
        data: { key: p.key, name: p.name, description: "Dự án dữ liệu mẫu báo cáo", status: "IN_PROGRESS", ownerId: userId.pm },
      }));

    for (const k of p.members) {
      const u = USERS.find((x) => x.key === k)!;
      await prisma.projectMember.upsert({
        where: { projectId_userId: { projectId: project.id, userId: userId[k] } },
        update: {},
        create: { projectId: project.id, userId: userId[k], role: u.projectRole },
      });
    }
    for (const l of LABELS) {
      await prisma.label.upsert({
        where: { projectId_name: { projectId: project.id, name: l.name } },
        update: {},
        create: { projectId: project.id, ...l },
      });
    }

    // Đã có task seed rồi thì bỏ qua phần task (idempotent)
    const already = await prisma.task.count({ where: { projectId: project.id, description: { startsWith: MARKER } } });
    if (already > 0) continue;

    const labels = await prisma.label.findMany({ where: { projectId: project.id } });
    const sprintOld =
      (await prisma.sprint.findFirst({ where: { projectId: project.id, name: "Demo Sprint 1" } })) ??
      (await prisma.sprint.create({
        data: { projectId: project.id, name: "Demo Sprint 1", status: "COMPLETED", startDate: daysAgo(35), endDate: daysAgo(15) },
      }));
    const sprintNow =
      (await prisma.sprint.findFirst({ where: { projectId: project.id, name: "Demo Sprint 2" } })) ??
      (await prisma.sprint.create({
        data: { projectId: project.id, name: "Demo Sprint 2", status: "ACTIVE", startDate: daysAgo(14), endDate: new Date(Date.now() + 7 * DAY) },
      }));

    const assignees = p.members.filter((k) => k !== "pm");
    const last = await prisma.task.findFirst({ where: { projectId: project.id }, orderBy: { number: "desc" }, select: { number: true } });
    let number = last?.number ?? 0;

    for (let i = 0; i < 32; i++) {
      number += 1;
      const createdAgo = 1 + Math.floor(rnd() * 59); // tạo rải trong 60 ngày
      const createdAt = daysAgo(createdAgo);
      const status = pick(STATUSES);
      const done = status === "DONE";
      // Hoàn thành sau khi tạo 1..min(20, createdAgo) ngày
      const completedAt = done ? daysAgo(Math.max(0, createdAgo - 1 - Math.floor(rnd() * Math.min(20, createdAgo)))) : undefined;
      // Task mở: ~40% quá hạn (hạn trong quá khứ), còn lại hạn tương lai
      const due = done
        ? new Date(createdAt.getTime() + (3 + Math.floor(rnd() * 12)) * DAY)
        : rnd() < 0.4
          ? daysAgo(1 + Math.floor(rnd() * 10))
          : new Date(Date.now() + (1 + Math.floor(rnd() * 14)) * DAY);
      const assignee = rnd() < 0.08 ? undefined : userId[pick(assignees)];
      const label = pick(labels);

      await prisma.task.create({
        data: {
          projectId: project.id,
          number,
          title: `${pick(TITLES)} #${number}`,
          description: `${MARKER} Dữ liệu mẫu cho báo cáo`,
          type: pick(TYPES),
          status,
          priority: pick(PRIORITIES),
          storyPoints: pick(POINTS),
          position: number * 1000,
          assigneeId: assignee,
          creatorId: userId[pick(["pm", "dept", "lead"])],
          sprintId: createdAgo > 20 ? sprintOld.id : sprintNow.id,
          dueDate: due,
          completedAt,
          createdAt,
          labels: { create: [{ labelId: label.id }] },
        },
      });
      created += 1;
    }
  }

  // Task riêng cho nhóm Mobile (gán cho 4 thành viên + leader); bỏ qua nếu dự án đã có
  for (const key of MB_PROJECTS) {
    const project = await prisma.project.findUnique({ where: { key } });
    if (!project) continue;
    const doneMb = await prisma.task.count({ where: { projectId: project.id, description: { startsWith: MARKER_MB } } });
    if (doneMb > 0) continue;

    const labels = await prisma.label.findMany({ where: { projectId: project.id } });
    const sprintOld =
      (await prisma.sprint.findFirst({ where: { projectId: project.id, name: "Demo Sprint 1" } })) ??
      (await prisma.sprint.create({
        data: { projectId: project.id, name: "Demo Sprint 1", status: "COMPLETED", startDate: daysAgo(35), endDate: daysAgo(15) },
      }));
    const sprintNow =
      (await prisma.sprint.findFirst({ where: { projectId: project.id, name: "Demo Sprint 2" } })) ??
      (await prisma.sprint.create({
        data: { projectId: project.id, name: "Demo Sprint 2", status: "ACTIVE", startDate: daysAgo(14), endDate: new Date(Date.now() + 7 * DAY) },
      }));
    const last = await prisma.task.findFirst({ where: { projectId: project.id }, orderBy: { number: "desc" }, select: { number: true } });
    let number = last?.number ?? 0;

    for (let i = 0; i < MB_TASKS_PER_PROJECT; i++) {
      number += 1;
      const createdAgo = 1 + Math.floor(rnd() * 59);
      const createdAt = daysAgo(createdAgo);
      // Xoay vòng trạng thái để đảm bảo đủ DONE / đang làm / quá hạn
      const status = ["DONE", "IN_PROGRESS", "TODO", "DONE", "IN_REVIEW", "BACKLOG", "DONE", "IN_PROGRESS", "TODO"][i % 9];
      const done = status === "DONE";
      const completedAt = done ? daysAgo(Math.max(0, createdAgo - 1 - Math.floor(rnd() * Math.min(20, createdAgo)))) : undefined;
      const due = done
        ? new Date(createdAt.getTime() + (3 + Math.floor(rnd() * 12)) * DAY)
        : i % 2 === 0
          ? daysAgo(1 + Math.floor(rnd() * 10)) // quá hạn
          : new Date(Date.now() + (1 + Math.floor(rnd() * 14)) * DAY);

      await prisma.task.create({
        data: {
          projectId: project.id,
          number,
          title: `${pick(TITLES)} #${number}`,
          description: `${MARKER_MB} Dữ liệu mẫu cho báo cáo (nhóm Mobile)`,
          type: pick(TYPES),
          status,
          priority: pick(PRIORITIES),
          storyPoints: pick(POINTS),
          position: number * 1000,
          assigneeId: userId[MB_KEYS[i % MB_KEYS.length]],
          creatorId: userId[pick(["pm", "lead2"])],
          sprintId: createdAgo > 20 ? sprintOld.id : sprintNow.id,
          dueDate: due,
          completedAt,
          createdAt,
          labels: { create: [{ labelId: pick(labels).id }] },
        },
      });
      created += 1;
    }
  }

  // Task rải trong THÁNG HIỆN TẠI và THÁNG TRƯỚC cho mọi người dùng demo (để kỳ "Tháng này" / "Tháng trước" luôn có dữ liệu).
  // Marker kèm YYYY-MM nên chạy lại ở tháng khác sẽ bổ sung dữ liệu tháng đó; chạy lại cùng tháng thì bỏ qua (idempotent).
  const VN_OFFSET = 7 * 3600000;
  const nowMs = Date.now();
  const nowVn = new Date(nowMs + VN_OFFSET);
  const monthKey = `${nowVn.getUTCFullYear()}-${String(nowVn.getUTCMonth() + 1).padStart(2, "0")}`;
  const MARKER_MONTH = `[seed:reports-demo:month:${monthKey}]`;
  // Đầu tháng hiện tại / tháng trước theo giờ VN (quy về UTC)
  const curStart = Date.UTC(nowVn.getUTCFullYear(), nowVn.getUTCMonth(), 1) - VN_OFFSET;
  const prevStart = Date.UTC(nowVn.getUTCFullYear(), nowVn.getUTCMonth() - 1, 1) - VN_OFFSET;
  // Đoạn thời gian đã trôi qua trong tháng hiện tại (tối thiểu 3 giờ để vẫn rải được vào ngày mùng 1)
  const curEnd = Math.max(nowMs - 60000, curStart + 3 * 3600000);
  const between = (a: number, b: number) => new Date(a + (b - a) * rnd());
  const dateOnly = (ms: number) => new Date(Math.floor(ms / DAY) * DAY);

  let monthCreated = 0;
  for (const p of PROJECTS) {
    const project = await prisma.project.findUnique({ where: { key: p.key } });
    if (!project) continue;
    if ((await prisma.task.count({ where: { projectId: project.id, description: { startsWith: MARKER_MONTH } } })) > 0) continue;

    const labels = await prisma.label.findMany({ where: { projectId: project.id } });
    const sprintNow = await prisma.sprint.findFirst({ where: { projectId: project.id, name: "Demo Sprint 2" } });
    const last = await prisma.task.findFirst({ where: { projectId: project.id }, orderBy: { number: "desc" }, select: { number: true } });
    let number = last?.number ?? 0;
    const OPEN = ["IN_PROGRESS", "IN_REVIEW", "TODO", "BACKLOG"];

    for (const [ui, key] of p.members.filter((k) => k !== "pm").entries()) {
      for (let s = 0; s < 5; s++) {
        number += 1;
        let createdAt: Date;
        let status = "DONE";
        let completedAt: Date | undefined;
        let due: Date;
        if (s === 0) {
          // Tạo + hoàn thành trong tháng này; ~70% đúng hạn
          createdAt = between(curStart, curStart + (curEnd - curStart) * 0.5);
          completedAt = between(createdAt.getTime(), curEnd);
          due = rnd() < 0.7 ? dateOnly(completedAt.getTime() + DAY) : dateOnly(completedAt.getTime() - DAY);
        } else if (s === 1) {
          // Tạo trong tháng này, đang mở, hạn tương lai
          createdAt = between(curStart, curEnd);
          status = OPEN[(ui + s) % OPEN.length];
          due = dateOnly(nowMs + (2 + Math.floor(rnd() * 10)) * DAY);
        } else if (s === 2) {
          // Tạo tháng trước, vẫn chưa xong và đã quá hạn
          createdAt = between(prevStart, curStart);
          status = OPEN[(ui + s) % 3];
          due = dateOnly(nowMs - (1 + Math.floor(rnd() * 3)) * DAY);
        } else if (s === 3) {
          // Tạo + hoàn thành trong tháng trước
          createdAt = between(prevStart, prevStart + (curStart - prevStart) * 0.6);
          completedAt = between(createdAt.getTime(), curStart - 3600000);
          due = rnd() < 0.7 ? dateOnly(completedAt.getTime() + DAY) : dateOnly(completedAt.getTime() - DAY);
        } else {
          // Tạo tháng trước, hoàn thành tháng này
          createdAt = between(prevStart, curStart);
          completedAt = between(curStart, curEnd);
          due = rnd() < 0.5 ? dateOnly(completedAt.getTime() + DAY) : dateOnly(curStart - DAY);
        }
        await prisma.task.create({
          data: {
            projectId: project.id,
            number,
            title: `${pick(TITLES)} #${number}`,
            description: `${MARKER_MONTH} Dữ liệu mẫu rải theo tháng`,
            type: pick(TYPES),
            status,
            priority: pick(PRIORITIES),
            storyPoints: pick(POINTS),
            position: number * 1000,
            assigneeId: userId[key],
            creatorId: userId[pick(["pm", "dept", "lead"])],
            sprintId: sprintNow?.id,
            dueDate: due,
            completedAt,
            createdAt,
            labels: labels.length ? { create: [{ labelId: pick(labels).id }] } : undefined,
          },
        });
        monthCreated += 1;
      }
    }
  }
  created += monthCreated;

  console.log(`Đã seed dữ liệu mẫu báo cáo: ${USERS.length} user, ${TEAMS.length} nhóm, ${PROJECTS.length} dự án, ${created} task mới.`);
  console.log(`Mật khẩu tất cả tài khoản: ${PASSWORD}`);
  console.log(`  pm@${EMAIL_DOMAIN}    Owner các dự án (xem tất cả nhóm)`);
  console.log(`  dept@${EMAIL_DOMAIN}  Trưởng bộ phận: phụ trách 2 nhóm BE+FE, quyền reports.view_all_teams (chỉ thấy BE+FE, không thấy QA)`);
  console.log(`  lead@${EMAIL_DOMAIN}  Trưởng nhóm QA: phụ trách 1 nhóm, quyền reports.view_own_team (khóa nhóm)`);
  console.log(`  lead2@${EMAIL_DOMAIN} Trưởng nhóm Mobile (MB): phụ trách 1 nhóm, reports.view_own_team (scope one_team), 4 thành viên mb1..mb4`);
  console.log(`  be1..be3 / fe1..fe3 / qa1..qa2 / mb1..mb4 @${EMAIL_DOMAIN}  Thành viên (chỉ reports.view_overview, scope self)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
