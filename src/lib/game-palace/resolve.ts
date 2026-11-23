import type { PrismaClient } from "@prisma/client";
import { matchTripPeople, type ResolvedPerson } from "./match";
import { tripDate } from "./prefill";
import type { GpTripPerson } from "./types";

export type TripResolution = {
  source: string; // "<kind>:<id>"
  title: string;
  date: string | null;
  place: string;
  people: ResolvedPerson[];
};

/** Not a server action on purpose: it can write gamePalaceUserId, so it must only run server-side from trusted data. */
export async function resolveTrip(
  db: Pick<PrismaClient, "person">,
  trip: {
  kind: string;
  id: string;
  title: string;
  start: string;
  localDate?: string;
  place: string;
  people: GpTripPerson[];
  },
): Promise<TripResolution> {
  return {
    source: `${trip.kind}:${trip.id}`,
    title: trip.title,
    date: tripDate(trip),
    place: trip.place,
    people: await matchTripPeople(db, trip.people),
  };
}
