import { prisma } from "@/lib/prisma";
import { gpConfigured } from "./config";
import { getGpTrip } from "./client";
import { matchTripPeople } from "./match";
import { cleanAmount, isoDay } from "./prefill";
import { csv, parseGpRef, type DeepLinkParams } from "./deeplink-parse";
import { resolveTrip, type TripResolution } from "./resolve";


/**
 * Contract section 4 receiving side: /expenses/new?gp=<kind>:<id>&occasion=&date=&amount=&people=&names=
 * Prefers GP's own record of the trip (has emails, so email matching works); falls back to just the
 * ids/names in the link when GP can't be reached. Only pre-fills: never saves.
 */
export async function buildDeepLink(
  params: DeepLinkParams,
  userId: string,
): Promise<{ trip: TripResolution; amount: string; usedFallback: boolean } | undefined> {
  const ref = parseGpRef(params.gp);
  if (!ref || !gpConfigured()) return undefined;
  const amount = cleanAmount(params.amount);
  const linkDate = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : null;
  const linkTitle = params.occasion?.trim().slice(0, 100) || null;

  const me = await prisma.person.findUnique({ where: { id: userId }, select: { email: true } });
  if (me?.email) {
    const r = await getGpTrip(ref.kind, ref.id, me.email);
    if (r.ok) {
      const trip = await resolveTrip(r.data);
      // The link's own title/date win if present (they are what the user clicked on).
      return {
        trip: { ...trip, title: linkTitle ?? trip.title, date: linkDate ?? trip.date },
        amount,
        usedFallback: false,
      };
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
  const people = await matchTripPeople(prisma, [
    ...ids.map((gpUserId) => ({ gpUserId, name: "Game Palace guest", email: null })),
    ...names.map((name) => ({ gpUserId: null, name, email: null })),
  ]);
  return {
    trip: {
      source: `${ref.kind}:${ref.id}`,
      title: linkTitle ?? "Game Palace trip",
      date: linkDate ?? isoDay(new Date().toISOString()),
      place: "",
      people,
    },
    amount,
    usedFallback: true,
  };
}
