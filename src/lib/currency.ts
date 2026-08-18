import Decimal from "decimal.js";
import { prisma } from "./prisma";

export async function getExchangeRates(): Promise<Map<string, Decimal>> {
  const rates = await prisma.exchangeRate.findMany();
  const map = new Map<string, Decimal>();
  for (const r of rates) map.set(r.currency, new Decimal(r.rateToHome.toString()));
  return map;
}

export async function getHomeCurrency(): Promise<string> {
  const settings = await prisma.settings.findUnique({ where: { id: 1 } });
  return settings?.homeCurrency ?? "USD";
}

export function toHome(amount: Decimal, currency: string, homeCurrency: string, rates: Map<string, Decimal>): Decimal {
  if (currency === homeCurrency) return amount;
  const rate = rates.get(currency);
  if (!rate) return amount; // no rate configured yet -- fall back to 1:1 rather than throwing
  return amount.times(rate);
}
