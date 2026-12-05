import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { withApiAuth } from "@/lib/api-guard";

const resetPasswordSchema = z.object({
  password: z.string().min(6).max(128),
});

/**
 * Chỉ Quản trị viên (ADMIN) mới có quyền đặt lại mật khẩu cho người dùng.
 * Tách riêng khỏi PATCH /api/users/[userId] để việc sửa thông tin không bao giờ đổi mật khẩu.
 */
export const POST = withApiAuth<{ params: Promise<{ userId: string }> }>(
  async (req: NextRequest, { params }, currentUser) => {
    const { userId } = await params;

    const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!target) {
      return NextResponse.json({ error: "Không tìm thấy người dùng" }, { status: 404 });
    }

    const body = await req.json().catch(() => null);
    const parsed = resetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Mật khẩu mới phải có từ 6 đến 128 ký tự" }, { status: 400 });
    }

    await prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await hashPassword(parsed.data.password),
        // Admin đặt lại mật khẩu cho người khác -> buộc người đó đổi lại ở lần đăng nhập kế tiếp
        mustChangePassword: currentUser.id !== userId,
        // Thu hồi toàn bộ session/token cũ của user này
        tokenVersion: { increment: 1 },
      },
    });

    return NextResponse.json({ ok: true });
  },
  { requiredRole: "ADMIN" }
);
