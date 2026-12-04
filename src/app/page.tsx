import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");

  // Chưa tham gia dự án nào -> /welcome; còn lại vào Dashboard (dự án lọc mặc định = dự án dùng gần nhất)
  const hasProject = await prisma.project.findFirst({
    where: user.role === "ADMIN" ? {} : { members: { some: { userId: user.id } } },
    select: { id: true },
  });
  if (!hasProject) redirect("/welcome");

  redirect("/dashboard");
}
