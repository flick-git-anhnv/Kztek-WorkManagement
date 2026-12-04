import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getMesstieConfig, isMesstieReady } from "@/lib/messtie/config";
import { markIvOnce, openEnvelope, type Envelope } from "@/lib/messtie/envelope";

type MesstieEvent =
  | { id: number; event: "message"; data: { threadId: string; type: "group" | "user"; text: string; senderName?: string } }
  | { id: number; event: "delivery"; data: { id: number; status: "sent" | "failed"; error?: string | null } };

/**
 * Webhook nhận sự kiện từ KZ-Messtie (INTEGRATION.md §5). URL public → bắt buộc giải mã phong bì đúng khóa/AAD,
 * kiểm tra lệch ts và iv dùng lại. Luôn trả 2xx cho sự kiện đã giải mã được (nếu không KZ-Messtie sẽ chặn hàng chờ).
 */
export async function POST(req: NextRequest) {
  const cfg = await getMesstieConfig();
  if (!isMesstieReady(cfg)) return NextResponse.json({ error: "KZ-Messtie chưa được bật" }, { status: 403 });

  const env = (await req.json().catch(() => null)) as Envelope | null;
  let ev: MesstieEvent;
  try {
    if (!env) throw new Error("empty");
    ev = openEnvelope<MesstieEvent>(cfg.keyring, cfg.clientId, "POST webhook", env);
  } catch {
    return NextResponse.json({ error: "Phong bì không hợp lệ" }, { status: 400 });
  }
  if (!markIvOnce(env.iv)) return NextResponse.json({ error: "iv đã dùng" }, { status: 400 });

  try {
    // Tin đến (event "message") không cần xử lý: gửi thông báo theo SĐT, không còn bước liên kết bằng mã.
    if (ev.event === "delivery") {
      const failed = ev.data.status === "failed";
      await prisma.zaloMessageLog.updateMany({
        where: { channel: "MESSTIE", providerMsgId: String(ev.data.id) },
        data: failed
          ? { status: "FAILED", errorMessage: ev.data.error || "KZ-Messtie gửi thất bại" }
          : { status: "SENT", sentAt: new Date() },
      });
    }
  } catch (error) {
    console.error("[Messtie] Lỗi xử lý sự kiện:", error);
  }

  return new NextResponse(null, { status: 200 });
}
