import type { PrismaClient } from "@prisma/client";
import { gpConfigured } from "./config";
import { getGpTrip, listGpPeople } from "./client";
import { isTripKind } from "./source";
import { matchTripPeople } from "./match";
import { cleanAmount, isoDay } from "./prefill";
import { csv, parseGpRef, type DeepLinkParams } from "./deeplink-parse";
import { resolveTrip, type TripResolution } from "./resolve";


const DEFAULT_TITLES = {
  stay: "Game Palace stay",
  event: "Game Palace event",
  grocery: "Grocery run",
  restock: "Restock",
  chore: "Chore",
} as const;

/**
 * Contract section 4 receiving side: /expenses/new?gp=<kind>:<id>&occasion=&date=&amount=&people=&names=
 * Prefers GP's own record of the trip (has emails, so email matching works); falls back to just the
 * ids/names in the link when GP can't be reached. Only pre-fills: never saves.
 */
export async function buildDeepLink(
  params: DeepLinkParams,
  userId: string,
  deps: { db?: Pick<PrismaClient, "person"> } = {},
): Promise<{ trip: TripResolution; amount: string; usedFallback: boolean } | undefined> {
  const prisma = deps.db ?? (await import("@/lib/prisma")).prisma;
  const ref = parseGpRef(params.gp);
  if (!ref || !gpConfigured()) return undefined;
  const amount = cleanAmount(params.amount);
  const linkDate = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : null;
  const linkTitle = params.occasion?.trim().slice(0, 100) || null;

  const trip = isTripKind(ref.kind);
  // Only stays and events are trips GP can describe. Other kinds (grocery run, restock, chore)
  // have no trip endpoint: prefill from the link alone and never treat that as an error.
  if (trip) {
    const me = await prisma.person.findUnique({ where: { id: userId }, select: { email: true } });
    if (me?.email) {
      const r = await getGpTrip(ref.kind, ref.id, me.email);
      if (r.ok) {
        const resolved = await resolveTrip(prisma, r.data);
        // The link's own title/date win if present (they are what the user clicked on).
        return {
          trip: { ...resolved, title: linkTitle ?? resolved.title, date: linkDate ?? resolved.date },
          amount,
          usedFallback: false,
        };
      }
    }
  }

  const ids = csv(params.people);
  // Each name is url-encoded before being comma-joined, so decode them individually.
  const names = csv(params.names).map((n) => {
    try {
      return decodeURIComponent(n);
    } catch {
      return n;
    }
  });
  // Best effort: GP's people list gives the ids in the link real names and emails (so email matching
  // and "Add as ghost" work). Failures are ignored.
  const known = new Map<string, { name: string; email: string | null }>();
  if (ids.length) {
    const list = await listGpPeople();
    if (list.ok) for (const p of list.data) known.set(p.gpUserId, { name: p.name, email: p.email?.toLowerCase() ?? null });
  }
  const people = await matchTripPeople(prisma, [
    ...ids.map((gpUserId) => ({
      gpUserId,
      name: known.get(gpUserId)?.name ?? "Game Palace guest",
      email: known.get(gpUserId)?.email ?? null,
    })),
    ...names.map((name) => ({ gpUserId: null, name, email: null })),
  ]);
  return {
    trip: {
      source: `${ref.kind}:${ref.id}`,
      title: linkTitle ?? DEFAULT_TITLES[ref.kind],
      date: linkDate ?? isoDay(new Date().toISOString()),
      place: "",
      people,
    },
    amount,
    usedFallback: trip, // the "couldn't reach GP" note only makes sense for trips
  };
}
