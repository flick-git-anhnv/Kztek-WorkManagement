import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { getSettingsAccess } from "@/lib/settings-access";
import { prisma } from "@/lib/prisma";
import {
  getZaloPersonalStatus,
  logoutZaloPersonal,
  startZaloPersonalQrLogin,
  updateZaloPersonalSettings,
  normalizeVnPhone,
  sendZaloPersonalMessage,
  ZaloPersonalError,
} from "@/lib/zalo/personal";

/**
 * GET: trạng thái phiên Zalo cá nhân (+ ảnh QR nếu đang chờ quét). Ảnh QR chỉ trả cho người có quyền sửa tab Zalo,
 * vì ai quét được mã này sẽ gắn tài khoản Zalo của họ làm tài khoản gửi tin của cả hệ thống.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const access = await getSettingsAccess(user);
  if (!access.canView) return NextResponse.json({ error: "Không có quyền xem cấu hình" }, { status: 403 });

  return NextResponse.json(await getZaloPersonalStatus({ includeQr: access.canEdit.zalo }));
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start-qr") }),
  z.object({ action: z.literal("logout") }),
  z.object({ action: z.literal("test"), phone: z.string().min(1).max(20) }),
]);

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  if (!(await getSettingsAccess(user)).canEdit.zalo) {
    return NextResponse.json({ error: "Bạn chưa được cấp quyền Tích hợp Zalo" }, { status: 403 });
  }

  const parsed = actionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  const body = parsed.data;

  if (body.action === "start-qr") {
    await startZaloPersonalQrLogin();
    return NextResponse.json({ success: true });
  }

  if (body.action === "logout") {
    await logoutZaloPersonal();
    return NextResponse.json({ success: true });
  }

  // test: gửi thử tới SĐT nhập tay, không phụ thuộc công tắc bật/tắt để Admin kiểm tra được trước khi bật
  if (!normalizeVnPhone(body.phone)) {
    return NextResponse.json({ error: "Số điện thoại không hợp lệ (VD: 0912345678)" }, { status: 400 });
  }
  const content = `[KZTEK Work Management] Tin nhắn thử nghiệm kết nối Zalo do ${user.name} gửi lúc ${new Date().toLocaleString("vi-VN")}.`;
  const log = await prisma.zaloMessageLog.create({
    data: { userId: user.id, phone: body.phone, channel: "PERSONAL", notificationType: "TEST", content, status: "PENDING" },
  });
  try {
    const result = await sendZaloPersonalMessage(body.phone, content);
    await prisma.zaloMessageLog.update({
      where: { id: log.id },
      data: { status: "SENT", sentAt: new Date(), providerMsgId: result.msgId != null ? String(result.msgId) : null },
    });
    return NextResponse.json({ success: true, message: "Gửi thử nghiệm thành công!" });
  } catch (err) {
    const message = err instanceof ZaloPersonalError ? err.message : "Lỗi không xác định khi gửi thử";
    await prisma.zaloMessageLog.update({ where: { id: log.id }, data: { status: "FAILED", errorMessage: message } });
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

const settingsSchema = z.object({ enabled: z.boolean().optional(), notifyOnAssign: z.boolean().optional() });

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  if (!(await getSettingsAccess(user)).canEdit.zalo) {
    return NextResponse.json({ error: "Bạn chưa được cấp quyền Tích hợp Zalo" }, { status: 403 });
  }
  const parsed = settingsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  await updateZaloPersonalSettings(parsed.data);
  return NextResponse.json({ success: true });
}
