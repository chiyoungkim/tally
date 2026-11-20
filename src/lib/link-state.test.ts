import { describe, expect, it } from "vitest";
import { LINK_TTL_MS, signLinkState, verifyLinkState } from "./link-state";

describe("link state", () => {
  const now = 1_700_000_000_000;
  it("round-trips the person id", () => {
    expect(verifyLinkState(signLinkState("p1", "s", now), "s", now + 1000)).toBe("p1");
  });
  it("rejects a wrong secret, tampering, malformed values and a missing secret", () => {
    const v = signLinkState("p1", "s", now);
    expect(verifyLinkState(v, "other", now)).toBeNull();
    const [payload, mac] = v.split(".");
    const forged = Buffer.from(`p2.${now + LINK_TTL_MS}.x`).toString("base64url");
    expect(verifyLinkState(`${forged}.${mac}`, "s", now)).toBeNull();
    expect(verifyLinkState(`${payload}.`, "s", now)).toBeNull();
    expect(verifyLinkState("a.b.c", "s", now)).toBeNull();
    expect(verifyLinkState(v, undefined, now)).toBeNull();
    expect(verifyLinkState(null, "s", now)).toBeNull();
  });
  it("expires after the TTL", () => {
    const v = signLinkState("p1", "s", now);
    expect(verifyLinkState(v, "s", now + LINK_TTL_MS - 1)).toBe("p1");
    expect(verifyLinkState(v, "s", now + LINK_TTL_MS + 1)).toBeNull();
  });
});
