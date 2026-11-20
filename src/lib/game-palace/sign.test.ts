import { describe, expect, it } from "vitest";
import {
  MAX_SKEW_SECONDS,
  REPLAY_WINDOW_MS,
  ReplayCache,
  parseSignatureHeader,
  signRequest,
  verifyRequest,
} from "./sign";

const secret = "s3cret-s3cret-s3cret-s3cret-0123";
const now = 1_900_000_000_000;
const base = { secret, method: "POST", pathWithQuery: "/api/x?a=1", body: '{"a":1}', now };
const verify = (header: string, over: Record<string, unknown> = {}, cache = new ReplayCache()) =>
  verifyRequest({
    secret,
    header,
    method: "POST",
    pathWithQuery: "/api/x?a=1",
    rawBody: '{"a":1}',
    now,
    replayCache: cache,
    ...over,
  });

describe("signing", () => {
  it("has the documented header shape", () => {
    expect(signRequest(base)).toMatch(/^t=1900000000,v1=[0-9a-f]{64}$/);
  });
  it("matches an independently computed HMAC (contract string format)", async () => {
    const { createHash, createHmac } = await import("node:crypto");
    const body = '{"a":1}';
    const t = 1_900_000_000;
    const expected = createHmac("sha256", secret)
      .update(`${t}.POST./api/x?a=1.${createHash("sha256").update(body).digest("hex")}`)
      .digest("hex");
    expect(signRequest(base)).toBe(`t=${t},v1=${expected}`);
  });
  it("empty body hashes the empty string", async () => {
    const { createHash, createHmac } = await import("node:crypto");
    const h = signRequest({ secret, method: "GET", pathWithQuery: "/p", now });
    const e = createHmac("sha256", secret)
      .update(`1900000000.GET./p.${createHash("sha256").update("").digest("hex")}`)
      .digest("hex");
    expect(h).toBe(`t=1900000000,v1=${e}`);
  });
  it("accepts a valid request", () => {
    expect(verify(signRequest(base))).toBe(true);
  });
  it("rejects tampering with body, path, method, secret", () => {
    const h = signRequest(base);
    expect(verify(h, { rawBody: '{"a":2}' })).toBe(false);
    expect(verify(h, { pathWithQuery: "/api/x?a=2" })).toBe(false);
    expect(verify(h, { method: "GET" })).toBe(false);
    expect(verify(h, { secret: "other" })).toBe(false);
  });
  it("rejects malformed or missing headers", () => {
    for (const h of ["", "garbage", "t=abc,v1=00", "t=1900000000", `t=1900000000,v1=${"g".repeat(64)}`, null, undefined]) {
      expect(verify(h as string)).toBe(false);
    }
    expect(parseSignatureHeader("t=1,v1=" + "a".repeat(64))).toEqual({ t: 1, v1: "a".repeat(64) });
  });
  it("rejects stale or future timestamps beyond 300s, accepts inside", () => {
    const h = signRequest(base);
    expect(verify(h, { now: now + MAX_SKEW_SECONDS * 1000 })).toBe(true);
    expect(verify(h, { now: now + (MAX_SKEW_SECONDS + 1) * 1000 })).toBe(false);
    expect(verify(h, { now: now - (MAX_SKEW_SECONDS + 1) * 1000 })).toBe(false);
  });
  it("rejects replays within 10 minutes, shares one cache, and forgets after the window", () => {
    const cache = new ReplayCache();
    const h = signRequest(base);
    expect(verify(h, {}, cache)).toBe(true);
    expect(verify(h, {}, cache)).toBe(false);
    // A forged request doesn't poison the cache for the genuine one.
    const h2 = signRequest({ ...base, body: '{"a":3}' });
    expect(verify(h2, { rawBody: "tampered" }, cache)).toBe(false);
    expect(verify(h2, { rawBody: '{"a":3}' }, cache)).toBe(true);
    expect(cache.checkAndRemember(1, "x", now + REPLAY_WINDOW_MS + 1)).toBe(false);
  });
});
