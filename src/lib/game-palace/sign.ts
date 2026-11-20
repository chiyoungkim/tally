import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** Max clock skew between the two apps, in seconds. */
export const MAX_SKEW_SECONDS = 300;
/** How long a seen (t, v1) pair is remembered, in ms. */
export const REPLAY_WINDOW_MS = 10 * 60 * 1000;

const sha256hex = (s: string) => createHash("sha256").update(s).digest("hex");

function mac(secret: string, t: number, method: string, pathWithQuery: string, body: string) {
  return createHmac("sha256", secret)
    .update(`${t}.${method.toUpperCase()}.${pathWithQuery}.${sha256hex(body)}`)
    .digest("hex");
}

/** Value for the `X-GP-Signature` header: `t=<unix seconds>,v1=<hex HMAC-SHA256>`. */
export function signRequest(opts: {
  secret: string;
  method: string;
  pathWithQuery: string;
  body?: string;
  now?: number; // ms
}): string {
  const t = Math.floor((opts.now ?? Date.now()) / 1000);
  return `t=${t},v1=${mac(opts.secret, t, opts.method, opts.pathWithQuery, opts.body ?? "")}`;
}

export function parseSignatureHeader(header: string | null | undefined): { t: number; v1: string } | null {
  if (!header) return null;
  let t: number | null = null;
  let v1: string | null = null;
  for (const part of header.split(",")) {
    const [k, v] = part.trim().split("=");
    if (k === "t" && /^\d{1,12}$/.test(v ?? "")) t = Number(v);
    if (k === "v1" && /^[0-9a-f]{64}$/.test(v ?? "")) v1 = v;
  }
  return t !== null && v1 !== null ? { t, v1 } : null;
}

/** Remembers recently seen signatures so a captured request can't be replayed. */
export class ReplayCache {
  private seen = new Map<string, number>();
  /** Returns true if (t, v1) was already seen inside the window; otherwise records it and returns false. */
  checkAndRemember(t: number, v1: string, now = Date.now()): boolean {
    for (const [k, at] of this.seen) if (now - at > REPLAY_WINDOW_MS) this.seen.delete(k);
    const key = `${t}.${v1}`;
    if (this.seen.has(key)) return true;
    this.seen.set(key, now);
    return false;
  }
}

const globalCache = globalThis as unknown as { __gpReplayCache?: ReplayCache };
export const defaultReplayCache = (globalCache.__gpReplayCache ??= new ReplayCache());

/**
 * True only for a well-formed, fresh (±300s), correctly signed, not-previously-seen request.
 * The replay cache is only written for requests whose signature is valid.
 */
export function verifyRequest(opts: {
  secret: string;
  header: string | null | undefined;
  method: string;
  pathWithQuery: string;
  rawBody: string;
  now?: number; // ms
  replayCache?: ReplayCache;
}): boolean {
  const now = opts.now ?? Date.now();
  const parsed = parseSignatureHeader(opts.header);
  if (!parsed) return false;
  if (Math.abs(Math.floor(now / 1000) - parsed.t) > MAX_SKEW_SECONDS) return false;
  const expected = Buffer.from(mac(opts.secret, parsed.t, opts.method, opts.pathWithQuery, opts.rawBody));
  const given = Buffer.from(parsed.v1);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  return !(opts.replayCache ?? defaultReplayCache).checkAndRemember(parsed.t, parsed.v1, now);
}
