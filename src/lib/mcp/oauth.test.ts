import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hasTestDb } from "@/test/db";
import { APP, REDIRECT, challenge, mcpEnv, verifier, wipe } from "@/test/mcp-setup";

let currentUid: string | null = null;
vi.mock("@/lib/prisma", async () => {
  const { createTestDb } = await import("@/test/db");
  return { prisma: createTestDb() };
});
vi.mock("@/auth", () => ({ auth: async () => (currentUid ? { user: { id: currentUid } } : null) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
}));

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.append(k, v);
  return f;
};
const post = (url: string, body: unknown, type = "application/json") =>
  new Request(url, { method: "POST", headers: { "content-type": type }, body: type === "application/json" ? JSON.stringify(body) : new URLSearchParams(body as Record<string, string>).toString() });
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

describe.skipIf(!hasTestDb)("MCP OAuth", () => {
  let db: typeof import("@/lib/prisma").prisma;
  let oauth: typeof import("@/lib/mcp/oauth");
  let register: typeof import("@/app/oauth/register/route");
  let tokenRoute: typeof import("@/app/oauth/token/route");
  let mcpRoute: typeof import("@/app/api/mcp/route");
  let actions: typeof import("@/app/oauth/authorize/actions");
  let page: typeof import("@/app/oauth/authorize/page");
  const ids: Record<string, string> = {};
  let clientId = "";

  async function consent(as: string | null, over: Record<string, string> = {}, decision = "allow"): Promise<string> {
    currentUid = as ? ids[as] : null;
    try {
      await actions.decideAuthorization(
        fd({ client_id: clientId, redirect_uri: REDIRECT, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "st", resource: `${APP}/api/mcp`, decision, ...over }),
      );
    } catch (e) {
      return String((e as Error).message).replace("NEXT_REDIRECT:", "");
    }
    throw new Error("no redirect");
  }
  const codeFrom = (url: string) => new URL(url).searchParams.get("code")!;
  const exchange = (code: string, over: Record<string, string> = {}) =>
    tokenRoute.POST(post(`${APP}/oauth/token`, { grant_type: "authorization_code", client_id: clientId, code, redirect_uri: REDIRECT, code_verifier: verifier, ...over }, "application/x-www-form-urlencoded"));
  const getCode = async (as = "Ada") => codeFrom(await consent(as));
  const tokens = async (as = "Ada") => (await (await exchange(await getCode(as))).json()) as { access_token: string; refresh_token: string; expires_in: number };
  const refresh = (rt: string) => tokenRoute.POST(post(`${APP}/oauth/token`, { grant_type: "refresh_token", client_id: clientId, refresh_token: rt }, "application/x-www-form-urlencoded"));

  beforeAll(async () => {
    mcpEnv();
    db = (await import("@/lib/prisma")).prisma;
    oauth = await import("@/lib/mcp/oauth");
    register = await import("@/app/oauth/register/route");
    tokenRoute = await import("@/app/oauth/token/route");
    mcpRoute = await import("@/app/api/mcp/route");
    actions = await import("@/app/oauth/authorize/actions");
    page = await import("@/app/oauth/authorize/page");
  });

  // the Postgres instance is shared with other test files: leave it empty
  afterAll(async () => {
    await wipe(db);
  });

  beforeEach(async () => {
    await wipe(db);
    ids.Ada = (await db.person.create({ data: { name: "Ada Member", email: "ada@example.com", passwordHash: "x", role: "MEMBER" } })).id;
    ids.Bo = (await db.person.create({ data: { name: "Bo Admin", email: "bo@example.com", passwordHash: "x", role: "ADMIN" } })).id;
    ids.Ghost = (await db.person.create({ data: { name: "Gus Ghost", isGhost: true } })).id;
    ids.Archie = (await db.person.create({ data: { name: "Archie", email: "archie@example.com", passwordHash: "x", archivedAt: new Date() } })).id;
    const res = await register.POST(post(`${APP}/oauth/register`, { client_name: "Claude", redirect_uris: [REDIRECT] }));
    clientId = ((await res.json()) as { client_id: string }).client_id;
  });

  it("publishes protected-resource and authorization-server metadata", async () => {
    const prm = await (await (await import("@/app/.well-known/oauth-protected-resource/api/mcp/route")).GET()).json();
    expect(prm).toMatchObject({ resource: `${APP}/api/mcp`, authorization_servers: [APP], bearer_methods_supported: ["header"] });
    const prmRoot = await (await (await import("@/app/.well-known/oauth-protected-resource/route")).GET()).json();
    expect(prmRoot.resource).toBe(`${APP}/api/mcp`);
    const asm = await (await (await import("@/app/.well-known/oauth-authorization-server/route")).GET()).json();
    expect(asm).toMatchObject({
      issuer: APP,
      authorization_endpoint: `${APP}/oauth/authorize`,
      token_endpoint: `${APP}/oauth/token`,
      registration_endpoint: `${APP}/oauth/register`,
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
    });
    expect(asm.grant_types_supported).toEqual(["authorization_code", "refresh_token"]);
  });

  it("answers 401 with a WWW-Authenticate pointer for a missing or bad bearer token", async () => {
    for (const headers of [{} as Record<string, string>, { authorization: "Bearer nope" }]) {
      const res = await mcpRoute.POST(new Request(`${APP}/api/mcp`, { method: "POST", headers, body: "{}" }));
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${APP}/.well-known/oauth-protected-resource/api/mcp"`);
    }
    expect((await mcpRoute.GET()).status).toBe(405);
  });

  it("registers public clients and rejects unsafe registrations", async () => {
    const ok = await register.POST(post(`${APP}/oauth/register`, { client_name: "Other\u0007 App", redirect_uris: ["http://localhost:3000/cb"] }));
    expect(ok.status).toBe(201);
    const body = await ok.json();
    expect(body).toMatchObject({ token_endpoint_auth_method: "none", client_name: "Other  App" });
    expect(body.client_id).toMatch(/^tlc_/);
    for (const bad of [
      { redirect_uris: ["http://evil.example/cb"] },
      { redirect_uris: ["https://ok.example/cb#frag"] },
      { redirect_uris: [] },
      { redirect_uris: [REDIRECT], token_endpoint_auth_method: "client_secret_basic" },
      { redirect_uris: [REDIRECT], grant_types: ["password"] },
    ]) {
      expect((await register.POST(post(`${APP}/oauth/register`, bad))).status).toBe(400);
    }
    expect((await register.POST(new Request(`${APP}/oauth/register`, { method: "POST", body: "not json" }))).status).toBe(400);
  });

  it("the authorize page sends a signed-out visitor through /login and back", async () => {
    currentUid = null;
    const params = { client_id: clientId, redirect_uri: REDIRECT, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "st" };
    let target = "";
    try {
      await page.default({ searchParams: Promise.resolve(params) });
    } catch (e) {
      target = (e as Error).message.replace("NEXT_REDIRECT:", "");
    }
    expect(target.startsWith("/login?next=")).toBe(true);
    const next = decodeURIComponent(target.slice("/login?next=".length));
    expect(next.startsWith("/oauth/authorize?")).toBe(true);
    expect(new URLSearchParams(next.split("?")[1]).get("client_id")).toBe(clientId);
    const { safeNext } = await import("@/lib/safe-next");
    expect(safeNext(next)).toBe(next); // the login round trip accepts it
    for (const bad of ["https://evil.example", "//evil.example", "/oauth/authorize", "/account", "/oauth/authorize?x=1\r\nSet-Cookie: a=b", undefined]) expect(safeNext(bad)).toBe("/");
  });

  it("shows 'Allow <client> to read and add to Tally as <name>?' with can / can't lists to any active person", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const params = { client_id: clientId, redirect_uri: REDIRECT, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "st", resource: `${APP}/api/mcp` };
    for (const who of ["Ada", "Bo"]) {
      currentUid = ids[who];
      const html = renderToStaticMarkup(await page.default({ searchParams: Promise.resolve(params) }));
      expect(html).toContain("Allow Claude to read and add to Tally as");
      expect(html).toContain(who === "Ada" ? "Ada Member" : "Bo Admin");
      expect(html).toContain("It can");
      expect(html).toContain("It can&#x27;t");
      expect(html).toContain('data-testid="consent-allow"');
    }
    for (const who of ["Ghost", "Archie"]) {
      currentUid = ids[who];
      const html = renderToStaticMarkup(await page.default({ searchParams: Promise.resolve(params) }));
      expect(html).toContain("can&#x27;t connect Claude");
      expect(html).not.toContain("consent-allow");
    }
    currentUid = ids.Ada;
    const bad = renderToStaticMarkup(await page.default({ searchParams: Promise.resolve({ ...params, client_id: "nope" }) }));
    expect(bad).toContain("not registered");
  });

  it("issues a code to any non-admin member, with state and issuer on the redirect", async () => {
    const url = new URL(await consent("Ada"));
    expect(url.origin + url.pathname).toBe(REDIRECT);
    expect(url.searchParams.get("state")).toBe("st");
    expect(url.searchParams.get("iss")).toBe(APP);
    expect(url.searchParams.get("code")).toMatch(/^tlcode_/);
  });

  it("refuses signed-out, ghost and archived people, and honours Cancel", async () => {
    for (const who of [null, "Ghost", "Archie"]) {
      const u = new URL(await consent(who));
      expect(u.searchParams.get("error")).toBe("access_denied");
      expect(u.searchParams.get("code")).toBeNull();
    }
    expect(new URL(await consent("Ada", {}, "deny")).searchParams.get("error")).toBe("access_denied");
    expect(await db.oauthCode.count()).toBe(0);
  });

  it("validates the request: unknown client, redirect mismatch, missing PKCE, wrong resource", async () => {
    expect(await consent("Ada", { client_id: "nope" })).toBe("/");
    expect(await consent("Ada", { redirect_uri: "https://evil.example/cb" })).toBe("/");
    const noPkce = new URL(await consent("Ada", { code_challenge_method: "plain" }));
    expect(noPkce.searchParams.get("error")).toBe("invalid_request");
    const wrongRes = new URL(await consent("Ada", { resource: "https://other.example/api/mcp" }));
    expect(wrongRes.searchParams.get("error")).toBe("invalid_target");
    expect(await db.oauthCode.count()).toBe(0);
  });

  it("exchanges a code for 1 h access + refresh tokens and stores only hashes", async () => {
    const code = await getCode();
    const res = await exchange(code);
    expect(res.status).toBe(200);
    const t = await res.json();
    expect(t).toMatchObject({ token_type: "Bearer", expires_in: 3600 });
    const row = await db.oauthToken.findFirstOrThrow();
    expect(row.accessHash).toBe(sha(t.access_token));
    expect(row.refreshHash).toBe(sha(t.refresh_token));
    expect(JSON.stringify(row)).not.toContain(t.access_token);
    expect(JSON.stringify(row)).not.toContain(t.refresh_token);
    expect(row.refreshExpiresAt.getTime() - row.createdAt.getTime()).toBeGreaterThan(29.9 * 86400_000);
    const codeRow = await db.oauthCode.findFirstOrThrow();
    expect(codeRow.codeHash).toBe(sha(code));
    expect(JSON.stringify(codeRow)).not.toContain(code);
    expect(row.resource).toBe(`${APP}/api/mcp`);
  });

  it("rejects a PKCE mismatch, wrong redirect_uri, wrong client and wrong resource", async () => {
    const wrongVerifier = "w".repeat(60);
    expect(await (await exchange(await getCode(), { code_verifier: wrongVerifier })).json()).toMatchObject({ error: "invalid_grant" });
    expect(await (await exchange(await getCode(), { redirect_uri: "https://claude.ai/other" })).json()).toMatchObject({ error: "invalid_grant" });
    expect(await (await exchange(await getCode(), { client_id: "someone-else" })).json()).toMatchObject({ error: "invalid_grant" });
    expect(await (await exchange(await getCode(), { resource: "https://other.example/api/mcp" })).json()).toMatchObject({ error: "invalid_target" });
    expect(await (await exchange(await getCode(), { code_verifier: "short" })).json()).toMatchObject({ error: "invalid_grant" });
    expect(await db.oauthToken.count()).toBe(0);
  });

  it("codes are single use, and replaying one revokes what it issued", async () => {
    const code = await getCode();
    const first = await (await exchange(code)).json();
    expect((await exchange(code)).status).toBe(400);
    const principal = await oauth.authenticateBearer(first.access_token);
    expect(principal).toBeNull(); // the whole grant was revoked
  });

  it("codes expire after 10 minutes", async () => {
    const code = await getCode();
    const later = new Date(Date.now() + 11 * 60_000);
    await expect(oauth.exchangeAuthorizationCode({ client_id: clientId, code, redirect_uri: REDIRECT, code_verifier: verifier }, later)).rejects.toMatchObject({ code: "invalid_grant" });
  });

  it("authenticates a bearer token for the person and expires it after an hour", async () => {
    const t = await tokens();
    const p = await oauth.authenticateBearer(t.access_token);
    expect(p?.person).toMatchObject({ id: ids.Ada, role: "MEMBER" });
    expect(await oauth.authenticateBearer(t.access_token, new Date(Date.now() + 61 * 60_000))).toBeNull();
    expect(await oauth.authenticateBearer("tla_unknown")).toBeNull();
  });

  it("checks the audience: a token minted for another resource is refused", async () => {
    const t = await tokens();
    await db.oauthToken.updateMany({ data: { resource: "https://other.example/api/mcp" } });
    expect(await oauth.authenticateBearer(t.access_token)).toBeNull();
  });

  it("rotates refresh tokens, invalidating the previous pair", async () => {
    const t = await tokens();
    const res = await refresh(t.refresh_token);
    expect(res.status).toBe(200);
    const t2 = await res.json();
    expect(t2.refresh_token).not.toBe(t.refresh_token);
    expect(await oauth.authenticateBearer(t.access_token)).toBeNull();
    expect((await oauth.authenticateBearer(t2.access_token))?.person.id).toBe(ids.Ada);
    const fam = await db.oauthToken.findMany();
    expect(new Set(fam.map((r) => r.familyId)).size).toBe(1);
  });

  it("revokes the whole family when an old refresh token is reused", async () => {
    const t = await tokens();
    const t2 = await (await refresh(t.refresh_token)).json();
    const reuse = await refresh(t.refresh_token);
    expect(reuse.status).toBe(400);
    expect(await oauth.authenticateBearer(t2.access_token)).toBeNull();
    expect((await refresh(t2.refresh_token)).status).toBe(400);
  });

  it("expires refresh tokens after 30 days and rejects other clients", async () => {
    const t = await tokens();
    await expect(oauth.exchangeRefreshToken({ client_id: clientId, refresh_token: t.refresh_token }, new Date(Date.now() + 31 * 86400_000))).rejects.toMatchObject({ code: "invalid_grant" });
    expect((await tokenRoute.POST(post(`${APP}/oauth/token`, { grant_type: "refresh_token", client_id: "other", refresh_token: t.refresh_token }, "application/x-www-form-urlencoded"))).status).toBe(400);
    expect((await tokenRoute.POST(post(`${APP}/oauth/token`, { grant_type: "password" }, "application/x-www-form-urlencoded"))).status).toBe(400);
  });

  it("revoking a connection kills access and refresh, and only the owner can do it", async () => {
    const t = await tokens();
    const conns = await oauth.listConnections(ids.Ada);
    expect(conns).toHaveLength(1);
    expect(conns[0].clientName).toBe("Claude");
    expect(await oauth.listConnections(ids.Bo)).toHaveLength(0);
    expect(await oauth.revokeFamily(conns[0].familyId, ids.Bo)).toBe(0); // someone else's connection
    expect((await oauth.authenticateBearer(t.access_token))?.person.id).toBe(ids.Ada);
    expect(await oauth.revokeFamily(conns[0].familyId, ids.Ada)).toBeGreaterThan(0);
    expect(await oauth.authenticateBearer(t.access_token)).toBeNull();
    expect((await refresh(t.refresh_token)).status).toBe(400);
    expect(await oauth.listConnections(ids.Ada)).toHaveLength(0);
  });

  it("cuts off a person who is archived afterwards, on the very next request and on refresh", async () => {
    const t = await tokens();
    expect(await oauth.authenticateBearer(t.access_token)).not.toBeNull();
    await db.person.update({ where: { id: ids.Ada }, data: { archivedAt: new Date() } });
    expect(await oauth.authenticateBearer(t.access_token)).toBeNull();
    expect((await refresh(t.refresh_token)).status).toBe(400);
    const res = await mcpRoute.POST(new Request(`${APP}/api/mcp`, { method: "POST", headers: { authorization: `Bearer ${t.access_token}` }, body: "{}" }));
    expect(res.status).toBe(401);
  });
});
