import { Prisma, type Person, type PrismaClient } from "@prisma/client";

export type ProvisionInput = { gpUserId: string; name: string; email: string | null };
export type ProvisionResult =
  | { ok: true; status: "exists" | "linked" | "created" | "created_ghost"; person: Person }
  | { ok: false; error: "linked_elsewhere" | "ambiguous_email" };

type Db = Pick<PrismaClient, "person">;
export type AuditFn = (
  personId: string,
  action: "CREATE" | "UPDATE",
  changes: Prisma.InputJsonValue,
) => Promise<void>;

/**
 * GP -> Tally "provision a person" (idempotent). Never changes an existing person's role and
 * never creates an ADMIN; new people are MEMBER with no password (they sign in with Google, which
 * auto-matches by email).
 */
export async function provisionPerson(
  db: Db,
  input: ProvisionInput,
  audit: AuditFn,
  attempt = 0,
): Promise<ProvisionResult> {
  const { gpUserId, name } = input;
  const email = input.email?.trim().toLowerCase() || null;

  const byGp = await db.person.findUnique({ where: { gamePalaceUserId: gpUserId } });
  if (byGp) return { ok: true, status: "exists", person: byGp };

  if (email) {
    const matches = await db.person.findMany({
      where: { email: { equals: email, mode: "insensitive" } },
      take: 2,
    });
    if (matches.length > 1) return { ok: false, error: "ambiguous_email" };
    if (matches.length === 1) {
      const existing = matches[0];
      if (existing.gamePalaceUserId && existing.gamePalaceUserId !== gpUserId) {
        return { ok: false, error: "linked_elsewhere" };
      }
      const person = await db.person.update({ where: { id: existing.id }, data: { gamePalaceUserId: gpUserId } });
      await audit(person.id, "UPDATE", { gamePalaceLinked: true, gpUserId, via: "game-palace" });
      return { ok: true, status: "linked", person };
    }
  }

  try {
    const person = await db.person.create({
      data: email
        ? { name, email, role: "MEMBER", isGhost: false, passwordHash: null, gamePalaceUserId: gpUserId }
        : { name, isGhost: true, role: "MEMBER", gamePalaceUserId: gpUserId },
    });
    await audit(person.id, "CREATE", {
      name,
      isGhost: !email,
      gamePalaceUserId: gpUserId,
      provisionedByGamePalace: true,
    });
    return { ok: true, status: email ? "created" : "created_ghost", person };
  } catch (e) {
    // Lost a race (same gpUserId or email created concurrently): re-run once to resolve to exists/linked.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && attempt < 1) {
      return provisionPerson(db, input, audit, attempt + 1);
    }
    throw e;
  }
}

/** Admin manual link of a Tally person to a GP user. Refuses a GP id already used by another person. */
export async function linkPersonToGp(
  db: Db,
  personId: string,
  gpUserId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const target = await db.person.findUnique({ where: { id: personId } });
  if (!target) return { ok: false, error: "Person not found" };
  if (target.gamePalaceUserId && target.gamePalaceUserId !== gpUserId) {
    return { ok: false, error: "This person is already linked to a different Game Palace user. Unlink first." };
  }
  const other = await db.person.findUnique({ where: { gamePalaceUserId: gpUserId } });
  if (other && other.id !== personId) {
    return { ok: false, error: `That Game Palace user is already linked to ${other.name}.` };
  }
  try {
    await db.person.update({ where: { id: personId }, data: { gamePalaceUserId: gpUserId } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, error: "That Game Palace user is already linked to someone else." };
    }
    throw e;
  }
  return { ok: true };
}
