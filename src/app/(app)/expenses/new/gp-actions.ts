"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { recordAudit } from "@/lib/audit";
import { gpConfigured } from "@/lib/game-palace/config";
import { getGpTrip, listGpTrips } from "@/lib/game-palace/client";
import { resolveTrip, type TripResolution } from "@/lib/game-palace/resolve";

export type TripSummary = {
  kind: "stay" | "event";
  id: string;
  title: string;
  start: string;
  end: string;
  place: string;
  peopleCount: number;
};

async function requesterEmail(): Promise<{ id: string; email: string } | { error: string }> {
  const user = await requireUser();
  if (!gpConfigured()) return { error: "The Game Palace link isn't configured." };
  const person = await prisma.person.findUnique({ where: { id: user.id }, select: { email: true } });
  if (!person?.email) return { error: "Your Tally account has no email, so the Game Palace can't find your trips." };
  return { id: user.id, email: person.email.toLowerCase() };
}

export async function listGpTripsAction(): Promise<{ ok: true; trips: TripSummary[] } | { ok: false; message: string }> {
  const who = await requesterEmail();
  if ("error" in who) return { ok: false, message: who.error };
  const r = await listGpTrips(who.email);
  if (!r.ok) return r;
  const trips = [...r.data].sort((a, b) => b.start.localeCompare(a.start)); // newest first
  return {
    ok: true,
    trips: trips.map((t) => ({
      kind: t.kind,
      id: t.id,
      title: t.title,
      start: t.start,
      end: t.end,
      place: t.place,
      peopleCount: t.people.length,
    })),
  };
}

/** Fetches one trip fresh from Game Palace (it re-checks visibility) and matches its people. */
export async function resolveGpTripAction(
  kind: string,
  id: string,
): Promise<{ ok: true; trip: TripResolution } | { ok: false; message: string }> {
  const who = await requesterEmail();
  if ("error" in who) return { ok: false, message: who.error };
  const r = await getGpTrip(kind, id, who.email);
  if (!r.ok) return r;
  return { ok: true, trip: await resolveTrip(prisma, r.data) };
}

/** "Add as ghost": reuses the person already linked to this GP user if there is one. */
export async function addGpGhostAction(input: {
  gpUserId: string | null;
  name: string;
}): Promise<{ ok: true; person: { id: string; name: string } } | { ok: false; message: string }> {
  const user = await requireUser();
  if (!gpConfigured()) return { ok: false, message: "The Game Palace link isn't configured." };
  const name = input.name.trim().slice(0, 100);
  if (!name) return { ok: false, message: "Name is required." };

  if (input.gpUserId) {
    const existing = await prisma.person.findUnique({ where: { gamePalaceUserId: input.gpUserId } });
    if (existing) return { ok: true, person: { id: existing.id, name: existing.name } };
  }
  const person = await prisma.person.create({
    data: { name, isGhost: true, gamePalaceUserId: input.gpUserId || null, createdById: user.id },
  });
  await recordAudit("PERSON", person.id, "CREATE", user.id, {
    name,
    isGhost: true,
    gamePalaceUserId: input.gpUserId || null,
    via: "game-palace-pull",
  });
  revalidatePath("/people");
  return { ok: true, person: { id: person.id, name: person.name } };
}

/** For trips whose people aren't all in one group: create a group with them (like Groups > New group). */
export async function createGroupForTripAction(input: {
  name: string;
  memberIds: string[];
}): Promise<{ ok: true; groupId: string } | { ok: false; message: string }> {
  const user = await requireUser();
  const name = input.name.trim().slice(0, 100);
  if (!name) return { ok: false, message: "Name is required." };
  const memberIds = Array.from(new Set([user.id, ...input.memberIds]));
  const found = await prisma.person.count({ where: { id: { in: memberIds } } });
  if (found !== memberIds.length) return { ok: false, message: "Some people no longer exist." };
  const group = await prisma.group.create({
    data: { name, members: { create: memberIds.map((personId) => ({ personId })) } },
  });
  await recordAudit("GROUP", group.id, "CREATE", user.id, { name, memberIds, via: "game-palace-pull" });
  revalidatePath("/groups");
  return { ok: true, groupId: group.id };
}
