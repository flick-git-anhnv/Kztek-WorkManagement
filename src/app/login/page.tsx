import { connection } from "next/server";

import { getQuickLoginAccounts } from "@/lib/quick-login";
import LoginForm from "./login-form";

export default async function LoginPage() {
  // Đọc env lúc request (không chốt giá trị khi build/prerender) — bản production
  // chạy standalone Docker, ENABLE_QUICK_LOGIN được truyền lúc chạy container.
  await connection();
  const quickLoginAccounts = getQuickLoginAccounts();

  return <LoginForm quickLoginAccounts={quickLoginAccounts} />;
}
