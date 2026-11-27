"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, AlertCircle, Loader2, LogOut, QrCode, RefreshCw, Send, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Status = {
  state: "LOGGED_OUT" | "STARTING" | "QR_READY" | "SCANNED" | "LOGGED_IN" | "ERROR";
  qrImage: string | null;
  scannedName: string | null;
  message: string | null;
  account: { id: string | null; name: string | null; loggedAt: string | null } | null;
  enabled: boolean;
  notifyOnAssign: boolean;
};

const API = "/api/integrations/zalo-personal";

/**
 * Tab "Zalo cá nhân": nếu chưa đăng nhập thì tự hiện mã QR để quét bằng app Zalo; đã đăng nhập thì hiện tài khoản,
 * công tắc bật/tắt, quy tắc thông báo giao việc và ô gửi thử theo SĐT.
 */
export function ZaloPersonalPanel({ canEdit }: { canEdit: boolean }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testPhone, setTestPhone] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const autoStarted = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(API, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không tải được trạng thái");
      setStatus(data);
      setError(null);
      return data as Status;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi kết nối");
      return null;
    }
  }, []);

  const post = useCallback(async (body: object) => {
    const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Thao tác thất bại");
    return data;
  }, []);

  const startQr = useCallback(async () => {
    try {
      await post({ action: "start-qr" });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tạo được mã QR");
    }
  }, [post, refresh]);

  // Lần đầu: nạp trạng thái; nếu chưa đăng nhập thì tự tạo QR (chỉ khi có quyền sửa)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const s = await refresh();
      if (cancelled || !s || autoStarted.current) return;
      if (canEdit && s.state === "LOGGED_OUT") {
        autoStarted.current = true;
        await startQr();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canEdit, refresh, startQr]);

  // Đang chờ quét -> poll 2s/lần để cập nhật QR mới / trạng thái đã quét / đã đăng nhập
  const waiting = status?.state === "STARTING" || status?.state === "QR_READY" || status?.state === "SCANNED";
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, [waiting, refresh]);

  async function patch(body: { enabled?: boolean; notifyOnAssign?: boolean }) {
    const res = await fetch(API, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error || "Lưu thất bại");
      return;
    }
    await refresh();
  }

  async function logout() {
    if (!confirm("Đăng xuất tài khoản Zalo đang dùng để gửi tin? Hệ thống sẽ ngừng gửi Zalo cá nhân cho tới khi quét QR lại.")) return;
    try {
      await post({ action: "logout" });
      autoStarted.current = true;
      await startQr();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Đăng xuất thất bại");
    }
  }

  async function sendTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const data = await post({ action: "test", phone: testPhone.trim() });
      setTestResult({ success: true, message: data.message || "Đã gửi" });
    } catch (e) {
      setTestResult({ success: false, message: e instanceof Error ? e.message : "Gửi thất bại" });
    } finally {
      setTesting(false);
    }
  }

  const loggedIn = status?.state === "LOGGED_IN";

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 min-w-0">
      {/* Card 1: Đăng nhập / QR */}
      <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6 space-y-4 shadow-sm">
        <div className="font-bold text-xs text-foreground flex items-center gap-2 border-b border-line/60 pb-3">
          <Smartphone className="h-4 w-4 text-accent" /> Tài Khoản Zalo Gửi Tin
        </div>

        {error && (
          <div className="rounded-xl border border-line bg-surface-2 p-3 text-xs font-medium flex items-center gap-2 text-foreground">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-accent" /> {error}
          </div>
        )}
        {status?.message && !loggedIn && (
          <div className="rounded-xl border border-line bg-surface-2 p-3 text-xs font-medium text-muted">{status.message}</div>
        )}

        {!status && <div className="text-xs text-muted flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang tải...</div>}

        {loggedIn && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-600">
              <CheckCircle2 className="h-4 w-4" /> Đã đăng nhập
            </div>
            <div className="rounded-xl border border-line p-3 text-xs space-y-1">
              <div><span className="text-muted">Tài khoản:</span> <strong>{status.account?.name || "—"}</strong></div>
              <div><span className="text-muted">Zalo ID:</span> <span className="font-mono">{status.account?.id || "—"}</span></div>
              <div><span className="text-muted">Đăng nhập lúc:</span> {status.account?.loggedAt ? new Date(status.account.loggedAt).toLocaleString("vi-VN") : "—"}</div>
            </div>
            {canEdit && (
              <Button variant="outline" size="sm" onClick={logout} className="gap-1.5 text-xs">
                <LogOut className="h-3.5 w-3.5" /> Đăng xuất / Đổi tài khoản
              </Button>
            )}
          </div>
        )}

        {status && !loggedIn && (
          <div className="space-y-3">
            {!canEdit ? (
              <div className="text-xs text-muted">Chưa đăng nhập. Chỉ người có quyền Tích hợp Zalo mới thấy mã QR.</div>
            ) : status.state === "SCANNED" ? (
              <div className="rounded-xl border border-line p-4 text-xs flex items-center gap-2 font-medium">
                <Loader2 className="h-4 w-4 animate-spin text-accent" />
                {status.scannedName ? `${status.scannedName} đã quét` : "Đã quét"} — hãy bấm xác nhận đăng nhập trên điện thoại.
              </div>
            ) : status.qrImage ? (
              <div className="flex flex-col items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`data:image/png;base64,${status.qrImage}`} alt="Mã QR đăng nhập Zalo" className="w-52 h-52 rounded-xl border border-line bg-white p-2" />
                <ol className="text-xs text-muted list-decimal pl-4 space-y-0.5 self-start">
                  <li>Mở Zalo trên điện thoại của tài khoản dùng để gửi tin.</li>
                  <li>Chọn biểu tượng quét QR (thanh tìm kiếm) và quét mã này.</li>
                  <li>Xác nhận đăng nhập trên điện thoại. Mã tự làm mới khi hết hạn.</li>
                </ol>
              </div>
            ) : (
              <div className="text-xs text-muted flex items-center gap-2">
                {status.state === "STARTING" ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang tạo mã QR...</> : "Chưa đăng nhập."}
              </div>
            )}
            {canEdit && (status.state === "ERROR" || status.state === "LOGGED_OUT") && (
              <Button size="sm" onClick={startQr} className="gap-1.5 text-xs">
                <QrCode className="h-3.5 w-3.5" /> Tạo mã QR để đăng nhập
              </Button>
            )}
          </div>
        )}

        <div className="rounded-xl border border-line bg-surface-2/60 p-3 text-[11px] text-muted leading-relaxed">
          Dùng thư viện không chính thức zca-js, mô phỏng Zalo Web. <strong className="text-foreground">Có rủi ro tài khoản bị Zalo khóa</strong> — nên dùng một tài khoản Zalo riêng của công ty, chỉ gửi tin công việc. Phiên đăng nhập được mã hóa trong CSDL.
        </div>
      </div>

      {/* Card 2: Bật/tắt + quy tắc + gửi thử */}
      <fieldset disabled={!canEdit} className="rounded-2xl border border-line bg-surface p-5 sm:p-6 space-y-4 shadow-sm min-w-0 m-0">
        <div className="font-bold text-xs text-foreground flex items-center justify-between border-b border-line/60 pb-3">
          <span>Quy Tắc Gửi & Thử Nghiệm</span>
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input type="checkbox" className="accent-[#F05922]" checked={status?.enabled ?? false} onChange={(e) => patch({ enabled: e.target.checked })} />
            Bật gửi tin
          </label>
        </div>

        <label className="flex items-start gap-2 text-xs cursor-pointer">
          <input type="checkbox" className="mt-0.5 accent-[#F05922]" checked={status?.notifyOnAssign ?? true} onChange={(e) => patch({ notifyOnAssign: e.target.checked })} />
          <span>
            <strong>Thông báo khi được giao việc mới</strong>
            <span className="block text-muted">Gửi tin Zalo tới SĐT trong hồ sơ của người được giao (kèm link mở công việc). Member không có SĐT hoặc đã tắt kênh Zalo trong tùy chọn cá nhân sẽ không nhận.</span>
          </span>
        </label>

        <div className="space-y-2 pt-2 border-t border-line/60">
          <Label className="text-xs font-semibold">Gửi thử theo số điện thoại</Label>
          <div className="flex gap-2">
            <Input placeholder="VD: 0912345678" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} className="text-xs" />
            <Button size="sm" onClick={sendTest} disabled={!loggedIn || !testPhone.trim() || testing} className="gap-1.5 text-xs shrink-0">
              {testing ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Gửi thử
            </Button>
          </div>
          {!loggedIn && <div className="text-[11px] text-muted">Cần đăng nhập Zalo trước khi gửi thử.</div>}
          {testResult && (
            <div className={`text-xs font-medium flex items-center gap-1.5 ${testResult.success ? "text-emerald-600" : "text-accent"}`}>
              {testResult.success ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />} {testResult.message}
            </div>
          )}
        </div>

        <div className="text-[11px] text-muted leading-relaxed">
          Số điện thoại của member do Admin nhập tại trang Quản trị Cơ cấu &amp; Phân quyền. Người nhận phải dùng Zalo và cho phép tìm kiếm bằng SĐT.
        </div>
      </fieldset>
    </div>
  );
}
