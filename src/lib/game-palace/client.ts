import { getGpConfig } from "./config";
import { signRequest } from "./sign";
import type { GpPerson, GpTrip, GpTripPerson } from "./types";

export type GpResult<T> = { ok: true; data: T } | { ok: false; message: string };

const timeoutMs = () => Number(process.env.GAME_PALACE_TIMEOUT_MS) || 8000;
const UNAVAILABLE = "Couldn't reach the Game Palace. Try again in a moment.";

/** Signed GET against Game Palace. Never throws: failures come back as friendly messages. */
async function gpGet(pathWithQuery: string): Promise<GpResult<unknown>> {
  const cfg = getGpConfig();
  if (!cfg) return { ok: false, message: "The Game Palace link isn't configured." };
  try {
    const res = await fetch(cfg.baseUrl + pathWithQuery, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-GP-Signature": signRequest({ secret: cfg.secret, method: "GET", pathWithQuery, now: uniqueNow(pathWithQuery) }),
      },
      signal: AbortSignal.timeout(timeoutMs()),
      cache: "no-store",
    });
    if (res.status === 404) return { ok: false, message: "Not found in the Game Palace (or you can't see it)." };
    if (res.status === 401) {
      return { ok: false, message: "The Game Palace rejected the link (shared secret mismatch). Ask an admin to check it." };
    }
    if (!res.ok) return { ok: false, message: UNAVAILABLE };
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, message: UNAVAILABLE };
  }
}

/**
 * The contract's replay check keys on (t, v1) with t in whole seconds, so two identical requests in
 * the same second would collide and the second would be rejected as a replay. Never reuse a
 * timestamp for the same request: bump by a second when needed (well inside the 300s skew window).
 */
const lastT = new Map<string, number>();
function uniqueNow(key: string): number {
  const t = Math.max(Math.floor(Date.now() / 1000), (lastT.get(key) ?? 0) + 1);
  if (lastT.size > 500) lastT.clear();
  lastT.set(key, t);
  return t * 1000;
}

const str = (v: unknown) => (typeof v === "string" ? v : null);

function parsePerson(v: unknown): GpTripPerson | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const name = str(o.name)?.trim();
  if (!name) return null;
  return {
    gpUserId: o.gpUserId === null || o.gpUserId === undefined ? null : String(o.gpUserId),
    name,
    email: str(o.email)?.trim().toLowerCase() || null,
    ...(o.rsvp === "maybe" ? { rsvp: "maybe" as const } : {}),
  };
}

export function parseTrip(v: unknown): GpTrip | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if ((o.kind !== "stay" && o.kind !== "event") || o.id === undefined || !str(o.title) || !str(o.start)) return null;
  return {
    kind: o.kind,
    id: String(o.id),
    title: str(o.title)!,
    start: str(o.start)!,
    ...(str(o.localDate) && /^\d{4}-\d{2}-\d{2}$/.test(str(o.localDate)!) ? { localDate: str(o.localDate)! } : {}),
    end: str(o.end) ?? str(o.start)!,
    place: str(o.place) ?? "",
    people: Array.isArray(o.people) ? o.people.map(parsePerson).filter((p): p is GpTripPerson => p !== null) : [],
    gpUrl: str(o.gpUrl) ?? undefined,
  };
}

export async function listGpTrips(
  requesterEmail: string,
  range?: { from?: string; to?: string },
): Promise<GpResult<GpTrip[]>> {
  const qs = new URLSearchParams({ email: requesterEmail.toLowerCase() });
  if (range?.from) qs.set("from", range.from);
  if (range?.to) qs.set("to", range.to);
  const r = await gpGet(`/api/integrations/tally/trips?${qs}`);
  if (!r.ok) return r;
  const trips = (r.data as { trips?: unknown[] })?.trips;
  if (!Array.isArray(trips)) return { ok: false, message: UNAVAILABLE };
  return { ok: true, data: trips.map(parseTrip).filter((t): t is GpTrip => t !== null) };
}

export async function getGpTrip(kind: string, id: string, requesterEmail: string): Promise<GpResult<GpTrip>> {
  const qs = new URLSearchParams({ email: requesterEmail.toLowerCase() });
  const r = await gpGet(`/api/integrations/tally/trips/${encodeURIComponent(kind)}/${encodeURIComponent(id)}?${qs}`);
  if (!r.ok) return r;
  const raw = r.data as { trip?: unknown };
  const trip = parseTrip(raw?.trip ?? r.data);
  return trip ? { ok: true, data: trip } : { ok: false, message: UNAVAILABLE };
}

export async function listGpPeople(q?: string): Promise<GpResult<GpPerson[]>> {
  const qs = new URLSearchParams();
  if (q) qs.set("q", q);
  const r = await gpGet(`/api/integrations/tally/people${qs.size ? `?${qs}` : ""}`);
  if (!r.ok) return r;
  const people = (r.data as { people?: unknown[] })?.people;
  if (!Array.isArray(people)) return { ok: false, message: UNAVAILABLE };
  const out: GpPerson[] = [];
  for (const p of people) {
    const o = p as Record<string, unknown>;
    if (o?.gpUserId === undefined || !str(o.name)) continue;
    out.push({
      gpUserId: String(o.gpUserId),
      name: str(o.name)!,
      email: str(o.email) ?? null,
      disabled: Boolean(o.disabled),
    });
  }
  return { ok: true, data: out };
}
