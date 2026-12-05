// Cấu hình "Đăng nhập nhanh 1-Click" ở trang /login — CHỈ dùng phía server.
// `server-only` (Next xử lý sẵn ở tầng compiler) làm build báo lỗi nếu module này
// bị import từ file "use client" — tránh lộ mật khẩu vào client bundle.
import "server-only";

export type QuickLoginAccount = {
  label: string;
  account: string;
  password: string;
};

// Khớp dữ liệu tạo bởi prisma/seed.ts
const DEFAULT_ACCOUNTS: QuickLoginAccount[] = [
  { label: "Admin Mặc Định", account: "admin", password: "Kztek@2026" },
  { label: "Alice (PM)", account: "alice@demo.dev", password: "demo123" },
  { label: "Bình (Dev)", account: "binh@demo.dev", password: "demo123" },
  { label: "Chi (Dev)", account: "chi@demo.dev", password: "demo123" },
];

// Định dạng QUICK_LOGIN_ACCOUNTS: "Nhãn|tài khoản|mật khẩu;Nhãn|tài khoản|mật khẩu".
// Tách theo 2 dấu "|" đầu tiên — phần còn lại là mật khẩu (được phép chứa "|").
// Mục sai định dạng (thiếu phần hoặc phần rỗng) bị bỏ qua.
function parseAccounts(raw: string): QuickLoginAccount[] {
  return raw.split(";").flatMap((entry) => {
    const [label = "", account = "", ...rest] = entry.split("|");
    const item = { label: label.trim(), account: account.trim(), password: rest.join("|").trim() };
    return item.label && item.account && item.password ? [item] : [];
  });
}

/**
 * Danh sách tài khoản đăng nhập nhanh; mảng rỗng khi tắt.
 * Chỉ bật khi `ENABLE_QUICK_LOGIN === "true"` (mặc định tắt — production/staging
 * không đặt biến này). Đọc env lúc request nên người gọi phải `await connection()`.
 */
export function getQuickLoginAccounts(): QuickLoginAccount[] {
  if (process.env.ENABLE_QUICK_LOGIN?.trim() !== "true") return [];
  const raw = process.env.QUICK_LOGIN_ACCOUNTS?.trim();
  return raw ? parseAccounts(raw) : DEFAULT_ACCOUNTS;
}
