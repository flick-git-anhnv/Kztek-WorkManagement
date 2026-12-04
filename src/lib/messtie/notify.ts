import { prisma } from "@/lib/prisma";
import { getMesstieConfig, isMesstieReady } from "@/lib/messtie/config";
import { messtieSend, MesstieError } from "@/lib/messtie/client";
import { normalizeVnPhone } from "@/lib/messtie/phone";

export type MesstieNotifyType = "ASSIGNED" | "STATUS_CHANGED" | "COMMENTED" | "MENTIONED" | "OVERDUE";

type Recipient = { id: string; phone?: string | null; messtieThreadId?: string | null };

/**
 * Gửi thông báo (giao việc / đổi trạng thái / bình luận / nhắc tên) qua KZ-Messtie tới Zalo của user.
 * - Đã có threadId cache → gửi thẳng theo threadId.
 * - Chưa có → gửi theo SĐT trong hồ sơ (§7.2), thành công thì cache threadId cho các lần sau. Không cần liên kết thủ công.
 * - SĐT bị 404 (chưa có Zalo/chặn tìm kiếm) được đánh dấu, không gửi lại tới khi đổi SĐT (tránh bị tự khóa do spam).
 * Trả true nếu tin đã vào hàng đợi. Không throw — lỗi ghi vào ZaloMessageLog.
 */
export async function notifyUserViaMesstie(
  recipient: Recipient,
  params: { type: MesstieNotifyType; title: string; message: string; link?: string }
): Promise<boolean> {
  try {
    const cfg = await getMesstieConfig();
    if (!isMesstieReady(cfg)) {
      console.log("[Messtie] Bỏ qua: chưa bật/cấu hình đủ KZ-Messtie");
      return false;
    }
    const enabled = params.type === "ASSIGNED" ? cfg.notifyOnAssign : params.type === "OVERDUE" ? cfg.overdueReminder : params.type === "STATUS_CHANGED" ? cfg.notifyOnStatusChange : cfg.notifyOnComment;
    if (!enabled) {
      console.log(`[Messtie] Bỏ qua ${params.type}: công tắc loại thông báo này đang tắt`);
      return false;
    }

    const phone = normalizeVnPhone(recipient.phone);
    let threadId = recipient.messtieThreadId || null;
    if (!threadId) {
      if (!phone) {
        // chưa có SĐT hợp lệ → bỏ qua, không gọi API (tránh 400 tính vào ngưỡng spam)
        console.log(`[Messtie] Bỏ qua user ${recipient.id}: chưa có SĐT Việt Nam hợp lệ trong hồ sơ`);
        return false;
      }
      const u = await prisma.user.findUnique({ where: { id: recipient.id }, select: { messtieNoZaloPhone: true } });
      if (u?.messtieNoZaloPhone === phone) {
        console.log(`[Messtie] Bỏ qua user ${recipient.id}: SĐT đã bị KZ-Messtie trả 404 trước đó (đổi SĐT để thử lại)`);
        return false;
      }
    }

    const text = [params.title, params.message, params.link].filter(Boolean).join("\n");
    const log = await prisma.zaloMessageLog.create({
      data: {
        userId: recipient.id,
        zaloUserId: threadId,
        channel: "MESSTIE",
        notificationType: params.type,
        content: text,
        status: "PENDING",
      },
    });

    try {
      const res = await messtieSend(threadId ? { threadId } : { phone: phone! }, text);
      threadId = res.threadId ?? threadId;
      await prisma.zaloMessageLog.update({
        where: { id: log.id },
        data: { zaloUserId: threadId, providerMsgId: res.id != null ? String(res.id) : null },
      });
      if (!recipient.messtieThreadId && res.threadId) await cacheThreadId(recipient.id, res.threadId);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[Messtie] Gửi thất bại cho user ${recipient.id}:`, message);
      await prisma.zaloMessageLog.update({ where: { id: log.id }, data: { status: "FAILED", errorMessage: message } });
      if (err instanceof MesstieError && err.status === 404 && !threadId && phone) {
        await prisma.user.update({ where: { id: recipient.id }, data: { messtieNoZaloPhone: phone } }).catch(() => {});
      }
      return false;
    }
  } catch (err) {
    console.error("[Messtie] Lỗi không mong đợi trong notifyUserViaMesstie:", err);
    return false;
  }
}

async function cacheThreadId(userId: string, threadId: string) {
  try {
    await prisma.$transaction([
      // threadId là unique: nếu user khác đang giữ (vd trùng SĐT), gỡ ở user đó trước
      prisma.user.updateMany({ where: { messtieThreadId: threadId, id: { not: userId } }, data: { messtieThreadId: null, messtieLinkedAt: null } }),
      prisma.user.update({ where: { id: userId }, data: { messtieThreadId: threadId, messtieLinkedAt: new Date(), messtieNoZaloPhone: null } }),
    ]);
  } catch (err) {
    console.error("[Messtie] Không cache được threadId:", err);
  }
}
