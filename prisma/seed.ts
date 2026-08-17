import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";

const prisma = new PrismaClient();

async function main() {
  await prisma.settings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, homeCurrency: process.env.HOME_CURRENCY ?? "USD" },
  });

  const email = process.env.ADMIN_EMAIL ?? "admin@example.com";
  const existing = await prisma.person.findUnique({ where: { email } });
  if (existing) {
    console.log(`Admin already exists: ${email}`);
    return;
  }

  const name = process.env.ADMIN_NAME ?? "Admin";
  const password = process.env.ADMIN_PASSWORD ?? randomBytes(9).toString("base64url");
  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.person.create({
    data: { name, email, passwordHash, role: "ADMIN" },
  });

  console.log("Created admin account:");
  console.log(`  email:    ${email}`);
  if (!process.env.ADMIN_PASSWORD) {
    console.log(`  password: ${password}  (generated - change it after logging in)`);
  } else {
    console.log(`  password: (set from ADMIN_PASSWORD env var)`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
