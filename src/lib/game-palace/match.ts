import { Prisma, type PrismaClient } from "@prisma/client";
import type { GpTripPerson } from "./types";

export type ResolvedPerson = {
  key: string;
  gpUserId: string | null;
  name: string;
  email: string | null;
  rsvp?: "yes" | "maybe";
  /** Tally person this trip person maps to, or null when unmatched. */
  personId: string | null;
  matchedBy: "gpUserId" | "email" | null;
};

type Db = Pick<PrismaClient, "person">;

/**
 * Contract matching rule, per trip person: 1) Person.gamePalaceUserId == gpUserId; 2) else same
 * email (case-insensitive), and then record gamePalaceUserId on that Person; 3) else unmatched.
 * Never matches by name. An email match whose Person is already linked to a DIFFERENT GP user is
 * treated as unmatched (it is a different identity).
 */
export async function matchTripPeople(db: Db, people: GpTripPerson[]): Promise<ResolvedPerson[]> {
  const out: ResolvedPerson[] = [];
  const used = new Set<string>();

  for (const [i, p] of people.entries()) {
    const base = { key: `${p.gpUserId ?? "n"}:${i}`, gpUserId: p.gpUserId, name: p.name, email: p.email, rsvp: p.rsvp };
    let personId: string | null = null;
    let matchedBy: ResolvedPerson["matchedBy"] = null;

    if (p.gpUserId) {
      const hit = await db.person.findUnique({ where: { gamePalaceUserId: p.gpUserId }, select: { id: true } });
      if (hit) {
        personId = hit.id;
        matchedBy = "gpUserId";
      }
    }
    if (!personId && p.email) {
      const hits = await db.person.findMany({
        where: { email: { equals: p.email, mode: "insensitive" } },
        select: { id: true, gamePalaceUserId: true },
        take: 2,
      });
      if (hits.length === 1) {
        const hit = hits[0];
        if (!hit.gamePalaceUserId) {
          if (p.gpUserId) {
            try {
              await db.person.update({ where: { id: hit.id }, data: { gamePalaceUserId: p.gpUserId } });
            } catch (e) {
              if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
            }
          }
          personId = hit.id;
          matchedBy = "email";
        } else if (hit.gamePalaceUserId === p.gpUserId) {
          personId = hit.id;
          matchedBy = "gpUserId";
        }
      }
    }

    if (personId && used.has(personId)) continue; // same person listed twice
    if (personId) used.add(personId);
    out.push({ ...base, personId, matchedBy });
  }
  return out;
}
