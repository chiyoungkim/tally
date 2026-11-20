import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** Name of the short-lived cookie that carries "link Google to the signed-in person" intent. */
export const LINK_COOKIE = "tally.google-link";
export const LINK_TTL_MS = 10 * 60 * 1000;

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const unb64 = (s: string) => Buffer.from(s, "base64url").toString("utf8");

function sign(payload: string, secret: string) {
  return createHmac("sha256", secret).update(`google-link:${payload}`).digest("base64url");
}

/** Returns `<base64url(personId.expiresAtMs.nonce)>.<hmac>`. */
export function signLinkState(personId: string, secret: string, now = Date.now()): string {
  const payload = b64(`${personId}.${now + LINK_TTL_MS}.${randomBytes(8).toString("hex")}`);
  return `${payload}.${sign(payload, secret)}`;
}

/** Returns the personId the state was issued for, or null if forged, malformed or expired. */
export function verifyLinkState(
  value: string | undefined | null,
  secret: string | undefined,
  now = Date.now(),
): string | null {
  if (!value || !secret) return null;
  const parts = value.split(".");
  if (parts.length !== 2) return null;
  const [payload, mac] = parts;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const [personId, exp] = unb64(payload).split(".");
  if (!personId || !Number.isFinite(Number(exp)) || Number(exp) < now) return null;
  return personId;
}
