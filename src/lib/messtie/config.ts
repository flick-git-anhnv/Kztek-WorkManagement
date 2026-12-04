import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret, isMasked } from "@/lib/crypto-secrets";
import type { Keyring } from "@/lib/messtie/envelope";

const SETTING_ID = "default";

export type MesstieConfig = {
  enabled: boolean;
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  keyring: Keyring;
  currentKid: string;
  notifyOnAssign: boolean;
  notifyOnStatusChange: boolean;
  notifyOnComment: boolean;
  overdueReminder: boolean;
  overdueHour: number;
};

export async function getMesstieConfig(): Promise<MesstieConfig> {
  const s = await prisma.systemSetting.findUnique({
    where: { id: SETTING_ID },
    select: {
      enableMesstie: true, messtieBaseUrl: true, messtieClientId: true, messtieClientSecret: true,
      messtieKeyring: true, messtieCurrentKid: true, messtieNotifyOnAssign: true,
      messtieNotifyOnStatusChange: true, messtieNotifyOnComment: true,
      messtieOverdueReminder: true, messtieOverdueHour: true,
    },
  });
  return {
    enabled: !!s?.enableMesstie,
    baseUrl: (s?.messtieBaseUrl || "").replace(/\/+$/, ""),
    clientId: s?.messtieClientId || "",
    clientSecret: decryptSecret(s?.messtieClientSecret),
    keyring: parseKeyring(decryptSecret(s?.messtieKeyring)),
    currentKid: s?.messtieCurrentKid || "",
    notifyOnAssign: s?.messtieNotifyOnAssign ?? true,
    notifyOnStatusChange: s?.messtieNotifyOnStatusChange ?? false,
    notifyOnComment: s?.messtieNotifyOnComment ?? false,
    overdueReminder: s?.messtieOverdueReminder ?? false,
    overdueHour: s?.messtieOverdueHour ?? 8,
  };
}

function parseKeyring(json: string): Keyring {
  try {
    const obj = JSON.parse(json || "{}") as Record<string, string>;
    return Object.fromEntries(Object.entries(obj).map(([kid, b64]) => [kid, Buffer.from(b64, "base64")]));
  } catch {
    return {};
  }
}

export function isMesstieReady(c: MesstieConfig): boolean {
  return c.enabled && !!c.baseUrl && !!c.clientId && !!c.clientSecret && !!c.keyring[c.currentKid];
}

/** Dữ liệu trả cho UI: không bao giờ lộ secret/key. */
export async function getMesstiePublicConfig() {
  const c = await getMesstieConfig();
  return {
    enabled: c.enabled,
    baseUrl: c.baseUrl,
    clientId: c.clientId,
    hasSecret: !!c.clientSecret,
    kids: Object.keys(c.keyring),
    currentKid: c.currentKid,
    notifyOnAssign: c.notifyOnAssign,
    notifyOnStatusChange: c.notifyOnStatusChange,
    notifyOnComment: c.notifyOnComment,
    overdueReminder: c.overdueReminder,
    overdueHour: c.overdueHour,
  };
}

export type MesstieConfigUpdate = {
  enabled?: boolean;
  baseUrl?: string;
  clientId?: string;
  clientSecret?: string; // rỗng/mặt nạ = giữ nguyên
  kid?: string;
  encryptionKey?: string; // base64 32 byte; rỗng = giữ nguyên
  notifyOnAssign?: boolean;
  notifyOnStatusChange?: boolean;
  notifyOnComment?: boolean;
  overdueReminder?: boolean;
  overdueHour?: number;
};

export async function updateMesstieConfig(u: MesstieConfigUpdate): Promise<void> {
  const data: Record<string, unknown> = {};
  if (u.enabled !== undefined) data.enableMesstie = u.enabled;
  if (u.baseUrl !== undefined) data.messtieBaseUrl = u.baseUrl.trim().replace(/\/+$/, "");
  if (u.clientId !== undefined) data.messtieClientId = u.clientId.trim();
  if (u.notifyOnAssign !== undefined) data.messtieNotifyOnAssign = u.notifyOnAssign;
  if (u.notifyOnStatusChange !== undefined) data.messtieNotifyOnStatusChange = u.notifyOnStatusChange;
  if (u.notifyOnComment !== undefined) data.messtieNotifyOnComment = u.notifyOnComment;
  if (u.overdueReminder !== undefined) data.messtieOverdueReminder = u.overdueReminder;
  if (u.overdueHour !== undefined) data.messtieOverdueHour = u.overdueHour;
  if (u.clientSecret && !isMasked(u.clientSecret)) data.messtieClientSecret = encryptSecret(u.clientSecret.trim());

  const key = u.encryptionKey?.trim();
  if (key && !isMasked(key)) {
    const kid = (u.kid || "").trim();
    if (!kid) throw new Error("Cần nhập kid đi kèm khóa mã hóa");
    if (Buffer.from(key, "base64").length !== 32) throw new Error("Khóa mã hóa phải là 32 byte (base64)");
    const cur = await getMesstieConfig();
    const ring: Record<string, string> = Object.fromEntries(Object.entries(cur.keyring).map(([k, v]) => [k, v.toString("base64")]));
    ring[kid] = key; // giữ khóa cũ trong keyring để giải mã tin còn gửi bằng khóa cũ (xem §3.4)
    data.messtieKeyring = encryptSecret(JSON.stringify(ring));
    data.messtieCurrentKid = kid;
  } else if (u.kid?.trim()) {
    const cur = await getMesstieConfig();
    if (cur.keyring[u.kid.trim()]) data.messtieCurrentKid = u.kid.trim();
  }

  await prisma.systemSetting.upsert({
    where: { id: SETTING_ID },
    update: data,
    create: { id: SETTING_ID, ...data },
  });
}
