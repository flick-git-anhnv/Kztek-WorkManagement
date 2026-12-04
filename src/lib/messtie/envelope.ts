import crypto from "node:crypto";

/**
 * Phong bì AES-256-GCM của KZ-Messtie (xem INTEGRATION.md §3).
 * AAD = "1|<clientId>|<ts>|<context>", data = base64(ciphertext ‖ tag 16 byte).
 */
export type Envelope = { v: 1; kid: string; ts: number; iv: string; data: string };
export type Keyring = Record<string, Buffer>;

const MAX_SKEW_MS = 5 * 60_000;

const aad = (clientId: string, ts: number, context: string) =>
  Buffer.from(`1|${clientId}|${ts}|${context}`, "utf8");

export function sealEnvelope(kid: string, key: Buffer, clientId: string, context: string, payload: unknown): Envelope {
  const ts = Date.now();
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(aad(clientId, ts, context));
  const data = Buffer.concat([c.update(JSON.stringify(payload), "utf8"), c.final(), c.getAuthTag()]);
  return { v: 1, kid, ts, iv: iv.toString("base64"), data: data.toString("base64") };
}

export function openEnvelope<T = unknown>(keyring: Keyring, clientId: string, context: string, env: Envelope, maxSkewMs = MAX_SKEW_MS): T {
  if (!env || env.v !== 1 || typeof env.data !== "string" || typeof env.iv !== "string") throw new Error("bad envelope");
  if (!Number.isFinite(env.ts) || Math.abs(Date.now() - env.ts) > maxSkewMs) throw new Error("ts skew");
  const key = keyring[env.kid];
  if (!key) throw new Error(`unknown kid ${env.kid}`);
  const raw = Buffer.from(env.data, "base64");
  if (raw.length < 16) throw new Error("bad envelope");
  const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(env.iv, "base64"));
  d.setAAD(aad(clientId, env.ts, context));
  d.setAuthTag(raw.subarray(raw.length - 16));
  const plain = Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]);
  return JSON.parse(plain.toString("utf8")) as T;
}

// Chống phát lại: mỗi iv chỉ dùng một lần (webhook là URL public). Bộ nhớ tiến trình, giữ 10 phút (> 2×skew).
const g = globalThis as unknown as { __messtieSeenIv?: Map<string, number> };
const seen = (g.__messtieSeenIv ??= new Map<string, number>());

/** true nếu iv chưa từng thấy (và ghi nhận lại). */
export function markIvOnce(iv: string): boolean {
  const now = Date.now();
  for (const [k, t] of seen) if (now - t > 10 * 60_000) seen.delete(k);
  if (seen.has(iv)) return false;
  seen.set(iv, now);
  return true;
}
