import { prisma } from "@/lib/prisma";
import { encryptSecret, decryptSecret } from "@/lib/crypto-secrets";
import type { API, Credentials, Zalo } from "zca-js";

/**
 * Tích hợp Zalo CÁ NHÂN (thư viện không chính thức zca-js): đăng nhập bằng QR một tài khoản Zalo "bot",
 * rồi gửi tin nhắn tới SĐT của từng member. Khác với tích hợp OA/ZNS (lib/zalo/client.ts) — không cần OA, không tốn phí,
 * nhưng có rủi ro bị Zalo khóa tài khoản nên: gửi tuần tự, giãn cách, chỉ gửi tin liên quan công việc.
 *
 * Phiên đăng nhập (cookie/imei/userAgent) lưu mã hóa trong SystemSetting; đối tượng API giữ trong bộ nhớ tiến trình
 * (globalThis để sống sót qua HMR). Chỉ phù hợp chạy 1 instance Next.js.
 */

export type ZaloPersonalState = "LOGGED_OUT" | "STARTING" | "QR_READY" | "SCANNED" | "LOGGED_IN" | "ERROR";

export type ZaloPersonalStatus = {
  state: ZaloPersonalState;
  qrImage: string | null; // base64 PNG (không kèm prefix data:)
  scannedName: string | null;
  message: string | null;
  account: { id: string | null; name: string | null; loggedAt: string | null } | null;
  enabled: boolean;
  notifyOnAssign: boolean;
};

type Runtime = {
  zalo: Zalo | null;
  api: API | null;
  state: ZaloPersonalState;
  qrImage: string | null;
  scannedName: string | null;
  message: string | null;
  abortQr: (() => unknown) | null;
  restorePromise: Promise<API | null> | null;
  uidCache: Map<string, string>;
  sendChain: Promise<unknown>;
  lastSentAt: number;
};

const g = globalThis as unknown as { __zaloPersonal?: Runtime };
const rt: Runtime = (g.__zaloPersonal ??= {
  zalo: null,
  api: null,
  state: "LOGGED_OUT",
  qrImage: null,
  scannedName: null,
  message: null,
  abortQr: null,
  restorePromise: null,
  uidCache: new Map(),
  sendChain: Promise.resolve(),
  lastSentAt: 0,
});

const SETTING_ID = "default";
const MIN_SEND_GAP_MS = 1500; // giãn cách giữa 2 tin để giảm nguy cơ bị Zalo đánh dấu spam

async function loadZaloLib() {
  return import("zca-js");
}

async function getZaloInstance(): Promise<Zalo> {
  if (!rt.zalo) {
    const { Zalo } = await loadZaloLib();
    rt.zalo = new Zalo();
  }
  return rt.zalo;
}

async function saveSetting(data: Record<string, unknown>) {
  await prisma.systemSetting.upsert({
    where: { id: SETTING_ID },
    update: data,
    create: { id: SETTING_ID, ...data },
  });
}

async function readStoredCredentials(): Promise<Credentials | null> {
  const row = await prisma.systemSetting.findUnique({
    where: { id: SETTING_ID },
    select: { zaloPersonalCredentials: true },
  });
  if (!row?.zaloPersonalCredentials) return null;
  try {
    const parsed = JSON.parse(decryptSecret(row.zaloPersonalCredentials)) as Credentials;
    return parsed?.cookie && parsed?.imei && parsed?.userAgent ? parsed : null;
  } catch {
    return null;
  }
}

async function persistLogin(api: API) {
  const ctx = api.getContext();
  const credentials: Credentials = {
    cookie: ctx.cookie.toJSON()?.cookies || [],
    imei: ctx.imei,
    userAgent: ctx.userAgent,
  };
  let accountId: string | null = null;
  let accountName: string | null = null;
  try {
    const { profile } = await api.fetchAccountInfo();
    accountId = profile.userId ?? null;
    accountName = profile.displayName || profile.username || null;
  } catch (err) {
    console.error("[ZaloPersonal] Không lấy được thông tin tài khoản:", err);
  }
  await saveSetting({
    zaloPersonalCredentials: encryptSecret(JSON.stringify(credentials)),
    zaloPersonalAccountId: accountId,
    zaloPersonalAccountName: accountName,
    zaloPersonalLoggedAt: new Date(),
  });
}

/**
 * Khôi phục phiên từ credentials đã lưu (khi server restart). Trả về null nếu chưa có / không còn hợp lệ.
 */
async function restoreSession(): Promise<API | null> {
  if (rt.api) return rt.api;
  if (rt.restorePromise) return rt.restorePromise;

  rt.restorePromise = (async () => {
    const credentials = await readStoredCredentials();
    if (!credentials) return null;
    try {
      const zalo = await getZaloInstance();
      const api = await zalo.login(credentials);
      rt.api = api;
      rt.state = "LOGGED_IN";
      rt.message = null;
      return api;
    } catch (err) {
      console.error("[ZaloPersonal] Khôi phục phiên thất bại:", err);
      rt.state = "ERROR";
      rt.message = "Phiên Zalo đã hết hạn hoặc không khôi phục được — vui lòng quét lại mã QR.";
      return null;
    } finally {
      rt.restorePromise = null;
    }
  })();
  return rt.restorePromise;
}

export async function getZaloPersonalStatus(opts: { includeQr: boolean }): Promise<ZaloPersonalStatus> {
  // Chưa có phiên trong bộ nhớ và không đang đăng nhập QR -> thử khôi phục từ DB
  if (!rt.api && rt.state === "LOGGED_OUT") {
    await restoreSession();
  }
  const row = await prisma.systemSetting.findUnique({
    where: { id: SETTING_ID },
    select: {
      enableZaloPersonal: true,
      notifyZaloPersonalOnAssign: true,
      zaloPersonalAccountId: true,
      zaloPersonalAccountName: true,
      zaloPersonalLoggedAt: true,
    },
  });
  return {
    state: rt.state,
    qrImage: opts.includeQr ? rt.qrImage : null,
    scannedName: rt.scannedName,
    message: rt.message,
    account:
      rt.state === "LOGGED_IN"
        ? {
            id: row?.zaloPersonalAccountId ?? null,
            name: row?.zaloPersonalAccountName ?? null,
            loggedAt: row?.zaloPersonalLoggedAt?.toISOString() ?? null,
          }
        : null,
    enabled: row?.enableZaloPersonal ?? false,
    notifyOnAssign: row?.notifyZaloPersonalOnAssign ?? true,
  };
}

/**
 * Bắt đầu đăng nhập QR (chạy nền). Trạng thái/ảnh QR được đọc qua getZaloPersonalStatus().
 * Gọi lại khi đang chờ quét sẽ giữ nguyên phiên QR hiện tại; gọi lại khi lỗi sẽ tạo QR mới.
 */
export async function startZaloPersonalQrLogin(): Promise<void> {
  if (rt.state === "STARTING" || rt.state === "QR_READY" || rt.state === "SCANNED") return;

  rt.state = "STARTING";
  rt.qrImage = null;
  rt.scannedName = null;
  rt.message = null;
  rt.api = null;

  const { Zalo, LoginQRCallbackEventType } = await loadZaloLib();
  const zalo = new Zalo();
  rt.zalo = zalo;

  zalo
    .loginQR({}, (event) => {
      switch (event.type) {
        case LoginQRCallbackEventType.QRCodeGenerated:
          rt.state = "QR_READY";
          rt.qrImage = event.data.image;
          rt.scannedName = null;
          rt.abortQr = event.actions.abort;
          break;
        case LoginQRCallbackEventType.QRCodeScanned:
          rt.state = "SCANNED";
          rt.scannedName = event.data.display_name || null;
          rt.abortQr = event.actions.abort;
          break;
        case LoginQRCallbackEventType.QRCodeExpired:
          // Mã QR hết hạn (~100s) -> tự tạo mã mới để trang cài đặt luôn có QR dùng được
          rt.state = "STARTING";
          rt.qrImage = null;
          event.actions.retry();
          break;
        case LoginQRCallbackEventType.QRCodeDeclined:
          rt.state = "STARTING";
          rt.qrImage = null;
          rt.message = "Yêu cầu đăng nhập bị từ chối trên điện thoại — đã tạo mã QR mới.";
          event.actions.retry();
          break;
        default:
          break;
      }
    })
    .then(async (api) => {
      rt.api = api;
      rt.abortQr = null;
      rt.qrImage = null;
      rt.scannedName = null;
      rt.message = null;
      rt.uidCache.clear();
      await persistLogin(api);
      rt.state = "LOGGED_IN";
    })
    .catch((err) => {
      console.error("[ZaloPersonal] Đăng nhập QR thất bại:", err);
      rt.abortQr = null;
      rt.qrImage = null;
      rt.api = null;
      rt.state = "ERROR";
      rt.message = err instanceof Error ? err.message : "Đăng nhập QR thất bại";
    });
}

export function cancelZaloPersonalQrLogin(): void {
  rt.abortQr?.();
}

export async function logoutZaloPersonal(): Promise<void> {
  cancelZaloPersonalQrLogin();
  try {
    await rt.api?.logout();
  } catch {
    // Bỏ qua: dù Zalo từ chối logout từ xa vẫn phải xóa phiên cục bộ
  }
  rt.api = null;
  rt.zalo = null;
  rt.abortQr = null;
  rt.state = "LOGGED_OUT";
  rt.qrImage = null;
  rt.scannedName = null;
  rt.message = null;
  rt.uidCache.clear();
  await saveSetting({
    zaloPersonalCredentials: null,
    zaloPersonalAccountId: null,
    zaloPersonalAccountName: null,
    zaloPersonalLoggedAt: null,
  });
}

export async function updateZaloPersonalSettings(data: { enabled?: boolean; notifyOnAssign?: boolean }): Promise<void> {
  const update: Record<string, unknown> = {};
  if (data.enabled !== undefined) update.enableZaloPersonal = data.enabled;
  if (data.notifyOnAssign !== undefined) update.notifyZaloPersonalOnAssign = data.notifyOnAssign;
  if (Object.keys(update).length) await saveSetting(update);
}

/**
 * Chuẩn hóa SĐT Việt Nam về dạng 84xxxxxxxxx; trả về null nếu không hợp lệ.
 */
export function normalizeVnPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[\s.\-()]/g, "").replace(/^\+/, "");
  if (/^0\d{9,10}$/.test(digits)) return "84" + digits.slice(1);
  if (/^84\d{9,10}$/.test(digits)) return digits;
  return null;
}

export class ZaloPersonalError extends Error {}

/**
 * Gửi 1 tin nhắn văn bản tới SĐT qua tài khoản Zalo cá nhân đã đăng nhập. Throw ZaloPersonalError khi thất bại.
 * Các lần gửi được xếp hàng tuần tự và giãn cách tối thiểu MIN_SEND_GAP_MS.
 */
export function sendZaloPersonalMessage(phone: string, text: string): Promise<{ msgId?: string | number }> {
  const run = async () => {
    const normalized = normalizeVnPhone(phone);
    if (!normalized) throw new ZaloPersonalError("Số điện thoại không hợp lệ");

    const api = rt.api ?? (await restoreSession());
    if (!api) throw new ZaloPersonalError("Tài khoản Zalo chưa đăng nhập — hãy quét QR trong Cài đặt > Zalo cá nhân");

    const wait = rt.lastSentAt + MIN_SEND_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    rt.lastSentAt = Date.now();

    try {
      let uid = rt.uidCache.get(normalized);
      if (!uid) {
        const user = await api.findUser(normalized);
        uid = user?.uid;
        if (!uid) throw new ZaloPersonalError("SĐT chưa đăng ký Zalo hoặc người dùng không cho phép tìm kiếm bằng SĐT");
        rt.uidCache.set(normalized, uid);
      }
      const { ThreadType } = await loadZaloLib();
      const res = await api.sendMessage(text, uid, ThreadType.User);
      return { msgId: res.message?.msgId };
    } catch (err) {
      if (err instanceof ZaloPersonalError) throw err;
      throw new ZaloPersonalError(err instanceof Error ? err.message : "Gửi tin Zalo thất bại");
    }
  };

  const result = rt.sendChain.then(run, run);
  rt.sendChain = result.catch(() => undefined);
  return result;
}

/**
 * Gửi thông báo công việc qua Zalo cá nhân tới member (theo SĐT trong hồ sơ). Không throw — mọi kết quả ghi vào ZaloMessageLog.
 * Trả về true nếu đã gửi thành công (để nơi gọi có thể bỏ qua kênh dự phòng OA/ZNS, tránh gửi trùng).
 */
export async function notifyUserViaZaloPersonal(
  recipient: { id: string; phone?: string | null },
  params: { type: "ASSIGNED" | "TEST"; title: string; message: string; link?: string }
): Promise<boolean> {
  try {
    if (!recipient.phone) {
      console.log(`[ZaloPersonal] Bỏ qua user ${recipient.id}: hồ sơ chưa có số điện thoại`);
      return false;
    }
    const row = await prisma.systemSetting.findUnique({
      where: { id: SETTING_ID },
      select: { enableZaloPersonal: true, notifyZaloPersonalOnAssign: true, zaloPersonalCredentials: true },
    });
    if (!row?.enableZaloPersonal || !row.zaloPersonalCredentials) {
      console.log("[ZaloPersonal] Bỏ qua: chưa bật 'Bật gửi tin' hoặc chưa đăng nhập QR");
      return false;
    }
    if (params.type === "ASSIGNED" && !row.notifyZaloPersonalOnAssign) {
      console.log("[ZaloPersonal] Bỏ qua: đang tắt 'Thông báo khi được giao việc mới'");
      return false;
    }

    const text = [`🔔 ${params.title}`, params.message, params.link].filter(Boolean).join("\n");
    const log = await prisma.zaloMessageLog.create({
      data: {
        userId: recipient.id,
        phone: recipient.phone,
        channel: "PERSONAL",
        notificationType: params.type,
        content: text,
        status: "PENDING",
      },
    });
    try {
      const result = await sendZaloPersonalMessage(recipient.phone, text);
      await prisma.zaloMessageLog.update({
        where: { id: log.id },
        data: { status: "SENT", sentAt: new Date(), providerMsgId: result.msgId != null ? String(result.msgId) : null },
      });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[ZaloPersonal] Gửi thất bại cho user ${recipient.id}:`, message);
      await prisma.zaloMessageLog.update({ where: { id: log.id }, data: { status: "FAILED", errorMessage: message } });
      return false;
    }
  } catch (err) {
    console.error("[ZaloPersonal] Lỗi không mong đợi trong notifyUserViaZaloPersonal:", err);
    return false;
  }
}
