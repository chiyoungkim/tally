import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

export const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

export function createTestDb() {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL! }),
  });
}

export async function resetDb(db: PrismaClient) {
  await db.account.deleteMany();
  await db.person.deleteMany();
}

let n = 0;
export function makePerson(
  db: PrismaClient,
  overrides: Partial<Parameters<PrismaClient["person"]["create"]>[0]["data"]> = {},
) {
  n += 1;
  return db.person.create({
    data: { name: `Person ${n}`, email: `person${n}@example.com`, passwordHash: "x", ...overrides },
  });
}
