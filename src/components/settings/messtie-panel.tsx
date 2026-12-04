"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, Save, Send, Waypoints } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type PublicConfig = {
  enabled: boolean;
  baseUrl: string;
  clientId: string;
  hasSecret: boolean;
  kids: string[];
  currentKid: string;
  notifyOnAssign: boolean;
  notifyOnStatusChange: boolean;
  notifyOnComment: boolean;
  overdueReminder: boolean;
  overdueHour: number;
};
type Connection = { ok: boolean; message: string } | null;

const API = "/api/integrations/messtie";

/** Tab KZ-Messtie: work-manager là một "client" của hệ thống điều phối tin nhắn Zalo (INTEGRATION.md). */
export function MesstiePanel({ canEdit }: { canEdit: boolean }) {
  const [cfg, setCfg] = useState<PublicConfig | null>(null);
  const [connection, setConnection] = useState<Connection>(null);
  const [form, setForm] = useState({ baseUrl: "", clientId: "", clientSecret: "", kid: "", encryptionKey: "" });
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testPhone, setTestPhone] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(API);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setMsg({ ok: false, text: data.error || "Không tải được cấu hình" });
    setCfg(data.config);
    setConnection(data.connection);
    setForm((f) => ({ ...f, baseUrl: data.config.baseUrl, clientId: data.config.clientId, kid: data.config.currentKid }));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save(patch: Record<string, unknown>) {
    setSaving(true);
    setMsg(null);
    const res = await fetch(API, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) return setMsg({ ok: false, text: data.error || "Không lưu được" });
    setMsg({ ok: true, text: "Đã lưu cấu hình" });
    setForm((f) => ({ ...f, clientSecret: "", encryptionKey: "" }));
    await load();
  }

  async function runOverdue() {
    setTesting(true);
    setMsg(null);
    const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ runOverdue: true }) });
    const data = await res.json().catch(() => ({}));
    setTesting(false);
    setMsg(res.ok ? { ok: true, text: data.message } : { ok: false, text: data.error || "Chạy thất bại" });
  }

  async function sendTest(lookupOnly = false) {
    setTesting(true);
    setMsg(null);
    const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: testPhone, lookupOnly }) });
    const data = await res.json().catch(() => ({}));
    setTesting(false);
    setMsg(res.ok ? { ok: true, text: data.message } : { ok: false, text: data.error || "Gửi thử thất bại" });
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const webhookUrl = typeof window !== "undefined" ? `${window.location.origin}/api/integrations/messtie/webhook` : "/api/integrations/messtie/webhook";

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 min-w-0">
      <fieldset disabled={!canEdit} className="rounded-2xl border border-line bg-surface p-5 sm:p-6 space-y-4 shadow-sm min-w-0 m-0">
        <div className="font-bold text-xs text-foreground flex items-center justify-between border-b border-line/60 pb-3">
          <span className="flex items-center gap-2"><Waypoints className="h-4 w-4 text-accent" /> Kết Nối Client KZ-Messtie</span>
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input type="checkbox" className="accent-[#F05922]" checked={cfg?.enabled ?? false} onChange={(e) => save({ enabled: e.target.checked })} />
            Bật
          </label>
        </div>

        {!cfg && <div className="text-xs text-muted flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang tải...</div>}

        <div className="space-y-1.5"><Label className="text-xs font-semibold">URL KZ-Messtie</Label>
          <Input placeholder="https://messtie.example.com" value={form.baseUrl} onChange={set("baseUrl")} className="text-xs" /></div>
        <div className="space-y-1.5"><Label className="text-xs font-semibold">Client ID</Label>
          <Input placeholder="kzm_..." value={form.clientId} onChange={set("clientId")} className="text-xs font-mono" /></div>
        <div className="space-y-1.5"><Label className="text-xs font-semibold">Client Secret {cfg?.hasSecret && <span className="text-muted font-normal">(đã lưu — để trống nếu giữ nguyên)</span>}</Label>
          <Input type="password" autoComplete="new-password" placeholder="kzm_sk_..." value={form.clientSecret} onChange={set("clientSecret")} className="text-xs font-mono" /></div>
        <div className="grid grid-cols-3 gap-3">
          <div className="space-y-1.5"><Label className="text-xs font-semibold">kid</Label>
            <Input placeholder="k1" value={form.kid} onChange={set("kid")} className="text-xs font-mono" /></div>
          <div className="space-y-1.5 col-span-2"><Label className="text-xs font-semibold">Khóa mã hóa AES-256 (base64) {cfg && cfg.kids.length > 0 && <span className="text-muted font-normal">(đã có: {cfg.kids.join(", ")})</span>}</Label>
            <Input type="password" autoComplete="new-password" placeholder="32 byte base64" value={form.encryptionKey} onChange={set("encryptionKey")} className="text-xs font-mono" /></div>
        </div>
        <div className="text-[11px] text-muted">Khi đổi khóa: nhập kid mới + khóa mới; khóa cũ vẫn được giữ để giải mã tin còn gửi bằng khóa cũ.</div>

        <Button size="sm" disabled={saving} onClick={() => save({ baseUrl: form.baseUrl, clientId: form.clientId, clientSecret: form.clientSecret, kid: form.kid, encryptionKey: form.encryptionKey })} className="gap-1.5 text-xs">
          {saving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Lưu cấu hình
        </Button>

        {msg && (
          <div className={`text-xs font-medium flex items-center gap-1.5 ${msg.ok ? "text-emerald-600" : "text-accent"}`}>
            {msg.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />} {msg.text}
          </div>
        )}
      </fieldset>

      <fieldset disabled={!canEdit} className="rounded-2xl border border-line bg-surface p-5 sm:p-6 space-y-4 shadow-sm min-w-0 m-0">
        <div className="font-bold text-xs text-foreground border-b border-line/60 pb-3">Trạng Thái, Webhook & Thử Nghiệm</div>

        {connection && (
          <div className={`text-xs font-bold flex items-center gap-1.5 ${connection.ok ? "text-emerald-600" : "text-accent"}`}>
            {connection.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />} {connection.message}
          </div>
        )}

        <div className="space-y-1.5">
          <Label className="text-xs font-semibold">URL Webhook (khai báo trong client trên KZ-Messtie)</Label>
          <Input readOnly value={webhookUrl} onFocus={(e) => e.currentTarget.select()} className="text-xs font-mono" />
          <div className="text-[11px] text-muted">Chọn kênh nhận <strong>Webhook</strong>. Webhook nhận kết quả giao (delivery) để cập nhật lịch sử gửi; mọi phong bì được xác thực AES-GCM, chống lệch giờ và dùng lại iv.</div>
        </div>

        <label className="flex items-start gap-2 text-xs cursor-pointer">
          <input type="checkbox" className="mt-0.5 accent-[#F05922]" checked={cfg?.notifyOnAssign ?? true} onChange={(e) => save({ notifyOnAssign: e.target.checked })} />
          <span><strong>Thông báo khi được giao việc mới</strong>
            <span className="block text-muted">Gửi tin Zalo 1-1 (kèm link việc) trực tiếp theo <strong>số điện thoại trong hồ sơ</strong> của người nhận, không cần liên kết. Cần bật quyền &quot;Cho phép gửi tin 1-1 qua số điện thoại&quot; cho client trên KZ-Messtie (mặc định tắt) và người nhận có Zalo.</span></span>
        </label>

        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <input type="checkbox" className="accent-[#F05922]" checked={cfg?.notifyOnStatusChange ?? false} onChange={(e) => save({ notifyOnStatusChange: e.target.checked })} />
          <strong>Thông báo khi đổi trạng thái công việc</strong>
        </label>
        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <input type="checkbox" className="accent-[#F05922]" checked={cfg?.notifyOnComment ?? false} onChange={(e) => save({ notifyOnComment: e.target.checked })} />
          <strong>Thông báo khi có bình luận / được nhắc tên</strong>
        </label>

        <div className="space-y-2 pt-2 border-t border-line/60">
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" className="accent-[#F05922]" checked={cfg?.overdueReminder ?? false} onChange={(e) => save({ overdueReminder: e.target.checked })} />
            <strong>Nhắc việc quá hạn mỗi ngày</strong>
          </label>
          <div className="flex items-center gap-2 text-xs pl-6">
            <span className="text-muted">Gửi lúc</span>
            <select
              value={cfg?.overdueHour ?? 8}
              disabled={!cfg?.overdueReminder}
              onChange={(e) => save({ overdueHour: Number(e.target.value) })}
              className="h-8 rounded-lg border border-line bg-surface-2 px-2 text-xs"
            >
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
            </select>
            <span className="text-muted">(giờ Việt Nam)</span>
            <Button size="sm" variant="outline" onClick={runOverdue} disabled={testing || !cfg?.overdueReminder} className="text-xs ml-auto">Chạy ngay</Button>
          </div>
          <div className="text-[11px] text-muted pl-6">Mỗi người nhận <strong>một tin tổng hợp</strong> các việc chưa xong đã quá hạn (tối đa 10 việc, bỏ việc trễ quá 90 ngày), theo SĐT trong hồ sơ. Người đã tắt toàn bộ thông báo Zalo trong tùy chọn cá nhân sẽ không nhận. &quot;Chạy ngay&quot; gửi thật cho mọi người đang có việc trễ.</div>
        </div>

        <div className="space-y-2 pt-2 border-t border-line/60">
          <Label className="text-xs font-semibold">Gửi thử theo số điện thoại</Label>
          <div className="flex gap-2">
            <Input placeholder="Để trống = SĐT trong hồ sơ của bạn" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} className="text-xs" />
            <Button size="sm" variant="outline" onClick={() => sendTest(true)} disabled={testing || !cfg?.enabled} className="text-xs shrink-0">Tra số</Button>
            <Button size="sm" onClick={() => sendTest(false)} disabled={testing || !cfg?.enabled} className="gap-1.5 text-xs shrink-0">
              {testing ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Gửi thử
            </Button>
          </div>
          <div className="text-[11px] text-muted">Chỉ hỗ trợ số Việt Nam. Lỗi 400/403/404 khi gửi/tra số bị KZ-Messtie tính vào ngưỡng tự khóa client — đừng bấm lặp.</div>
        </div>
      </fieldset>
    </div>
  );
}
