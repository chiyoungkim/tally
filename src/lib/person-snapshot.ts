import type { PrismaClient } from "@prisma/client";
import type { PersonSnapshot } from "./token-refresh";

/** What the 5-minute session refresh needs to know about a person. */
export async function loadPersonSnapshot(
  db: Pick<PrismaClient, "person">,
  id: string,
): Promise<PersonSnapshot | null> {
  const p = await db.person.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      archivedAt: true,
      isGhost: true,
      passwordHash: true,
      accounts: { where: { provider: "google" }, select: { id: true }, take: 1 },
    },
  });
  if (!p) return null;
  return {
    id: p.id,
    name: p.name,
    email: p.email,
    role: p.role,
    archivedAt: p.archivedAt,
    isGhost: p.isGhost,
    // Linking Google retires the password; a null hash also means there's no password to use.
    passwordRetired: !p.passwordHash || p.accounts.length > 0,
  };
}
