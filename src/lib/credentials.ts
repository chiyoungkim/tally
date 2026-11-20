import type { PrismaClient } from "@prisma/client";

/**
 * Password sign-in check. Returns the person, or null for any failure (unknown email, no password,
 * Google linked, wrong password) so the login page can't be used to probe which emails exist.
 */
export async function verifyPasswordLogin(
  db: Pick<PrismaClient, "person">,
  email: string,
  password: string,
  compare: (password: string, hash: string) => Promise<boolean>,
) {
  const person = await db.person.findUnique({
    where: { email },
    include: { accounts: { where: { provider: "google" }, select: { id: true }, take: 1 } },
  });
  // Linking Google retires the password (also covers accounts linked before that rule).
  if (!person || !person.passwordHash || person.accounts.length > 0) return null;
  if (!(await compare(password, person.passwordHash))) return null;
  return person;
}
