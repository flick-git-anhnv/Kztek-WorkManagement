/**
 * Chạy một lần khi server Next khởi động. Đặt bộ hẹn giờ nhắc việc quá hạn (KZ-Messtie) — chỉ ở runtime Node.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const g = globalThis as unknown as { __overdueTimer?: NodeJS.Timeout };
  if (g.__overdueTimer) return;

  const tick = async () => {
    try {
      const { runOverdueReminders } = await import("@/lib/messtie/overdue");
      await runOverdueReminders();
    } catch (err) {
      console.error("[Messtie] Lỗi nhắc việc quá hạn:", err);
    }
  };
  g.__overdueTimer = setInterval(tick, 10 * 60_000); // kiểm tra mỗi 10 phút; chỉ chạy khi tới giờ cấu hình và chưa chạy hôm nay
  g.__overdueTimer.unref?.();
  setTimeout(tick, 60_000).unref?.();
}
