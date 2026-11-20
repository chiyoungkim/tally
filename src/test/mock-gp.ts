import http from "node:http";
import { ReplayCache, verifyRequest } from "@/lib/game-palace/sign";
import type { GpPerson, GpTrip } from "@/lib/game-palace/types";

export type MockGp = {
  url: string;
  requests: { path: string; signatureOk: boolean; email: string | null }[];
  setTrips(trips: GpTrip[]): void;
  setPeople(people: GpPerson[]): void;
  setDelayMs(ms: number): void;
  close(): Promise<void>;
};

/** A fake Game Palace that verifies Tally's request signatures and serves the contract's GET endpoints. */
export async function startMockGp(secret: string, port = 0): Promise<MockGp> {
  let trips: GpTrip[] = [];
  let people: GpPerson[] = [];
  let delayMs = 0;
  const requests: MockGp["requests"] = [];
  const cache = new ReplayCache();

  const server = http.createServer((req, res) => {
    const pathWithQuery = req.url ?? "/";
    const u = new URL(pathWithQuery, "http://x");
    const ok = verifyRequest({
      secret,
      header: req.headers["x-gp-signature"] as string | undefined,
      method: req.method ?? "GET",
      pathWithQuery,
      rawBody: "",
      replayCache: cache,
    });
    requests.push({ path: pathWithQuery, signatureOk: ok, email: u.searchParams.get("email") });
    const send = (status: number, body: unknown) => {
      setTimeout(() => {
        res.statusCode = status;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(body));
      }, delayMs);
    };
    if (!ok) return send(401, {});
    const email = u.searchParams.get("email")?.toLowerCase() ?? "";
    // Visibility stand-in: a trip is visible to the requester if their email is among its people.
    const visible = (t: GpTrip) => t.people.some((p) => p.email?.toLowerCase() === email);

    if (u.pathname === "/api/integrations/tally/people") {
      const q = (u.searchParams.get("q") ?? "").toLowerCase();
      return send(200, { people: people.filter((p) => !q || p.name.toLowerCase().includes(q)) });
    }
    if (u.pathname === "/api/integrations/tally/trips") {
      return send(200, { trips: trips.filter(visible).sort((a, b) => b.start.localeCompare(a.start)) });
    }
    const m = u.pathname.match(/^\/api\/integrations\/tally\/trips\/([^/]+)\/(.+)$/);
    if (m) {
      const kind = decodeURIComponent(m[1]);
      const id = decodeURIComponent(m[2]);
      const t = trips.find((x) => x.kind === kind && x.id === id && visible(x));
      return t ? send(200, t) : send(404, { error: "not_found" });
    }
    send(404, {});
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  const addr = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${addr.port}`,
    requests,
    setTrips: (t) => (trips = t),
    setPeople: (p) => (people = p),
    setDelayMs: (ms) => (delayMs = ms),
    close: () => new Promise((r) => server.close(() => r())),
  };
}
