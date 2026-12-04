import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { getSettingsAccess } from "@/lib/settings-access";
import { getMesstiePublicConfig, updateMesstieConfig } from "@/lib/messtie/config";
import { messtieLookupPhone, messtieSend, messtieStatus, MesstieError } from "@/lib/messtie/client";
import { runOverdueReminders } from "@/lib/messtie/overdue";
import { normalizeVnPhone } from "@/lib/messtie/phone";
import { prisma } from "@/lib/prisma";

async function guard(write: boolean) {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 }) };
  const access = await getSettingsAccess(user);
  if (write ? !access.canEdit.zalo : !access.canView) {
    return { error: NextResponse.json({ error: "Bạn chưa được cấp quyền Tích hợp Zalo" }, { status: 403 }) };
  }
  return { user };
}

/** GET: cấu hình công khai (không lộ secret/key) + trạng thái kết nối KZ-Messtie. */
export async function GET() {
  const g = await guard(false);
  if (g.error) return g.error;
  const config = await getMesstiePublicConfig();
  let connection: { ok: boolean; message: string } | null = null;
  if (config.enabled) {
    try {
      const s = await messtieStatus();
      connection = { ok: s.status === "connected", message: s.status === "connected" ? "Đã kết nối" : `${s.status}${s.detail ? `: ${s.detail}` : ""}` };
    } catch (e) {
      connection = { ok: false, message: e instanceof Error ? e.message : "Không kết nối được" };
    }
  }
  return NextResponse.json({ config, connection });
}

const updateSchema = z.object({
  enabled: z.boolean().optional(),
  baseUrl: z.string().max(300).refine((u) => !u || /^https?:\/\//i.test(u), "URL phải bắt đầu bằng http:// hoặc https://").optional(),
  clientId: z.string().max(100).optional(),
  clientSecret: z.string().max(300).optional(),
  kid: z.string().max(20).optional(),
  encryptionKey: z.string().max(100).optional(),
  notifyOnAssign: z.boolean().optional(),
  notifyOnStatusChange: z.boolean().optional(),
  notifyOnComment: z.boolean().optional(),
  overdueReminder: z.boolean().optional(),
  overdueHour: z.number().int().min(0).max(23).optional(),
});

export async function PUT(req: NextRequest) {
  const g = await guard(true);
  if (g.error) return g.error;
  const parsed = updateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ" }, { status: 400 });
  try {
    await updateMesstieConfig(parsed.data);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Không lưu được" }, { status: 400 });
  }
  return NextResponse.json({ success: true, config: await getMesstiePublicConfig() });
}

const testSchema = z.object({ phone: z.string().max(30).optional(), lookupOnly: z.boolean().optional(), runOverdue: z.boolean().optional() });

/** POST: gửi thử (hoặc chỉ tra số) theo SĐT nhập vào; để trống thì dùng SĐT trong hồ sơ của người đang đăng nhập. */
export async function POST(req: NextRequest) {
  const g = await guard(true);
  if (g.error) return g.error;
  const parsed = testSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });

  if (parsed.data.runOverdue) {
    const r = await runOverdueReminders({ force: true });
    return NextResponse.json(r
      ? { success: true, message: `Đã chạy nhắc việc quá hạn: ${r.users} người có việc trễ, ${r.sent} tin vào hàng đợi` }
      : { success: false, error: "Chưa bật KZ-Messtie hoặc chưa bật nhắc việc quá hạn" }, { status: r ? 200 : 400 });
  }

  let raw = parsed.data.phone?.trim();
  if (!raw) raw = (await prisma.user.findUnique({ where: { id: g.user!.id }, select: { phone: true } }))?.phone ?? "";
  const phone = normalizeVnPhone(raw);
  if (!phone) return NextResponse.json({ error: "Số điện thoại không hợp lệ (chỉ hỗ trợ số Việt Nam). Nhập SĐT hoặc cập nhật hồ sơ." }, { status: 400 });

  try {
    if (parsed.data.lookupOnly) {
      const r = await messtieLookupPhone(phone);
      return NextResponse.json({ success: true, message: `Tìm thấy Zalo: ${r.name || "(không có tên)"}` });
    }
    const r = await messtieSend({ phone }, `[KZTEK Work Management] Tin nhắn thử nghiệm kết nối KZ-Messtie lúc ${new Date().toLocaleString("vi-VN")}.`);
    return NextResponse.json({ success: true, message: `Đã đưa vào hàng đợi (id ${r.id ?? "?"}) — gửi tới ${r.recipientName || phone}` });
  } catch (e) {
    const status = e instanceof MesstieError && e.status && e.status >= 400 && e.status < 600 ? e.status : 502;
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "Thất bại" }, { status });
  }
}
