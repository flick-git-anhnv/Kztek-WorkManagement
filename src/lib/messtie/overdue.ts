import { prisma } from "@/lib/prisma";
import { getAppBaseUrl } from "@/lib/system-config";
import { getUserNotificationPreference } from "@/lib/notification-preferences";
import { getMesstieConfig, isMesstieReady } from "@/lib/messtie/config";
import { notifyUserViaMesstie } from "@/lib/messtie/notify";

/**
 * Nhắc việc quá hạn qua KZ-Messtie: mỗi ngày một lần, vào giờ cấu hình (giờ Việt Nam, UTC+7 không có DST),
 * gửi cho mỗi người MỘT tin tổng hợp các việc chưa xong đã quá hạn (tránh spam Zalo, giữ send guard).
 * Quá hạn = hạn chót trước 00:00 hôm nay (giờ VN). Chỉ phù hợp chạy 1 instance; vẫn chống trùng bằng
 * cách "giành" ngày chạy trong DB trước khi gửi.
 */

const VN_OFFSET_MS = 7 * 3600_000;
const MAX_LINES = 10;
const MAX_DAYS_LATE = 90; // việc trễ quá lâu coi như bỏ quên, không nhắc mãi

function vnNow(now = new Date()) {
  const vn = new Date(now.getTime() + VN_OFFSET_MS);
  return {
    hour: vn.getUTCHours(),
    dateKey: vn.toISOString().slice(0, 10),
    startOfTodayUtc: new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()) - VN_OFFSET_MS),
  };
}

export async function runOverdueReminders(opts: { force?: boolean } = {}): Promise<{ users: number; sent: number } | null> {
  const cfg = await getMesstieConfig();
  if (!isMesstieReady(cfg) || !cfg.overdueReminder) return null;

  const { hour, dateKey, startOfTodayUtc } = vnNow();
  if (opts.force) {
    // Chạy tay cũng tính là đã nhắc hôm nay, để lượt tự động không gửi trùng
    await prisma.systemSetting.updateMany({ where: { id: "default" }, data: { messtieOverdueLastRunOn: dateKey } });
  } else {
    if (hour < cfg.overdueHour) return null;
    // Giành ngày chạy: chỉ một tiến trình thắng
    const claimed = await prisma.systemSetting.updateMany({
      where: { id: "default", OR: [{ messtieOverdueLastRunOn: null }, { messtieOverdueLastRunOn: { not: dateKey } }] },
      data: { messtieOverdueLastRunOn: dateKey },
    });
    if (claimed.count === 0) return null;
  }

  const earliest = new Date(startOfTodayUtc.getTime() - MAX_DAYS_LATE * 86400_000);
  const tasks = await prisma.task.findMany({
    where: {
      status: { not: "DONE" },
      assigneeId: { not: null },
      dueDate: { lt: startOfTodayUtc, gte: earliest },
      assignee: { isActive: true },
      project: { status: { notIn: ["COMPLETED", "CANCELLED"] } },
    },
    select: {
      id: true, number: true, title: true, dueDate: true, projectId: true, assigneeId: true,
      project: { select: { key: true } },
      assignee: { select: { id: true, phone: true, messtieThreadId: true } },
    },
    orderBy: { dueDate: "asc" },
  });

  const byUser = new Map<string, { assignee: NonNullable<(typeof tasks)[number]["assignee"]>; items: typeof tasks }>();
  for (const t of tasks) {
    if (!t.assignee) continue;
    const e = byUser.get(t.assignee.id) ?? { assignee: t.assignee, items: [] };
    e.items.push(t);
    byUser.set(t.assignee.id, e);
  }

  let sent = 0;
  for (const { assignee, items } of byUser.values()) {
    // Tôn trọng người đã tắt toàn bộ thông báo Zalo trong tùy chọn cá nhân
    const pref = await getUserNotificationPreference(assignee.id);
    if (!(pref.zaloOnAssign || pref.zaloOnStatusChange || pref.zaloOnComment || pref.zaloOnMention)) continue;

    const lines = items.slice(0, MAX_LINES).map((t) => {
      const days = Math.max(1, Math.floor((startOfTodayUtc.getTime() - t.dueDate!.getTime()) / 86400_000) + 1);
      return `• ${t.project.key}-${t.number} ${t.title} (trễ ${days} ngày)`;
    });
    if (items.length > MAX_LINES) lines.push(`… và ${items.length - MAX_LINES} việc khác`);

    const ok = await notifyUserViaMesstie(assignee, {
      type: "OVERDUE",
      title: `⏰ Bạn có ${items.length} việc quá hạn`,
      message: lines.join("\n"),
      link: `${getAppBaseUrl()}/projects/${items[0].projectId}/board?taskId=${items[0].id}`,
    });
    if (ok) sent++;
    await new Promise((r) => setTimeout(r, 1500)); // giãn cách giữa các người nhận
  }
  console.log(`[Messtie] Nhắc việc quá hạn ${dateKey}: ${byUser.size} người có việc trễ, đã đưa vào hàng đợi ${sent} tin`);
  return { users: byUser.size, sent };
}
