"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";

export async function updateHomeCurrencyAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  await requireAdmin();

  const currency = (formData.get("homeCurrency") as string)?.trim().toUpperCase();
  if (!currency || currency.length !== 3) return "Enter a 3-letter currency code, e.g. USD";

  await prisma.settings.upsert({
    where: { id: 1 },
    update: { homeCurrency: currency },
    create: { id: 1, homeCurrency: currency },
  });

  revalidatePath("/settings");
  revalidatePath("/");
}

const rateSchema = z.object({
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .length(3, "Currency must be a 3-letter code, e.g. EUR"),
  rateToHome: z.string().refine((v) => {
    const d = new Decimal(v || "0");
    return !d.isNaN() && d.gt(0);
  }, "Enter a rate greater than zero"),
});

export async function upsertExchangeRateAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  await requireAdmin();

  const parsed = rateSchema.safeParse({
    currency: formData.get("currency"),
    rateToHome: formData.get("rateToHome"),
  });
  if (!parsed.success) return parsed.error.issues[0]?.message ?? "Invalid input";

  const { currency, rateToHome } = parsed.data;

  await prisma.exchangeRate.upsert({
    where: { currency },
    update: { rateToHome },
    create: { currency, rateToHome },
  });

  revalidatePath("/settings");
}

export async function deleteExchangeRateAction(currency: string): Promise<void> {
  await requireAdmin();
  await prisma.exchangeRate.delete({ where: { currency } });
  revalidatePath("/settings");
}

export async function updateInviteCodeAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  await requireAdmin();

  const raw = (formData.get("inviteCode") as string)?.trim();
  const inviteCode = raw || null;

  await prisma.settings.upsert({
    where: { id: 1 },
    update: { inviteCode },
    create: { id: 1, inviteCode },
  });

  revalidatePath("/settings");
  return undefined;
}
