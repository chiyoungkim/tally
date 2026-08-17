import Decimal from "decimal.js";
import { prisma } from "./prisma";

export type Debt = { debtorId: string; creditorId: string; amount: Decimal };

/**
 * Greedily matches creditors (positive net) against debtors (negative net)
 * to produce the minimum number of pairwise transfers that settle a set of
 * net balances. Used both to decompose a single expense's payments/splits
 * into pairwise debts, and to simplify a group's overall debts for display.
 */
export function settleNets(nets: Map<string, Decimal>): Debt[] {
  const creditors: { id: string; amount: Decimal }[] = [];
  const debtors: { id: string; amount: Decimal }[] = [];

  for (const [id, net] of nets) {
    if (net.gt(0)) creditors.push({ id, amount: net });
    else if (net.lt(0)) debtors.push({ id, amount: net.abs() });
  }

  // deterministic ordering so recomputation is stable
  creditors.sort((a, b) => b.amount.cmp(a.amount) || a.id.localeCompare(b.id));
  debtors.sort((a, b) => b.amount.cmp(a.amount) || a.id.localeCompare(b.id));

  const debts: Debt[] = [];
  let ci = 0;
  let di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const c = creditors[ci];
    const d = debtors[di];
    const transfer = Decimal.min(c.amount, d.amount);
    if (transfer.gt(0)) {
      debts.push({ debtorId: d.id, creditorId: c.id, amount: transfer });
      c.amount = c.amount.minus(transfer);
      d.amount = d.amount.minus(transfer);
    }
    if (c.amount.lte(0)) ci++;
    if (d.amount.lte(0)) di++;
  }

  return debts;
}

function addDebt(ledger: Map<string, Map<string, Decimal>>, debtorId: string, creditorId: string, amount: Decimal) {
  if (debtorId === creditorId || amount.lte(0)) return;
  if (!ledger.has(debtorId)) ledger.set(debtorId, new Map());
  const row = ledger.get(debtorId)!;
  row.set(creditorId, (row.get(creditorId) ?? new Decimal(0)).plus(amount));
}

async function getExchangeRates(): Promise<Map<string, Decimal>> {
  const rates = await prisma.exchangeRate.findMany();
  const map = new Map<string, Decimal>();
  for (const r of rates) map.set(r.currency, new Decimal(r.rateToHome.toString()));
  return map;
}

export async function getHomeCurrency(): Promise<string> {
  const settings = await prisma.settings.findUnique({ where: { id: 1 } });
  return settings?.homeCurrency ?? "USD";
}

function toHome(amount: Decimal, currency: string, homeCurrency: string, rates: Map<string, Decimal>): Decimal {
  if (currency === homeCurrency) return amount;
  const rate = rates.get(currency);
  if (!rate) return amount; // no rate configured yet -- fall back to 1:1 rather than throwing
  return amount.times(rate);
}

export type LedgerOptions = { groupId?: string };

/**
 * Builds the full directional debt ledger (ledger[debtor][creditor] = amount
 * owed, in home currency) from every posted expense and settlement,
 * optionally scoped to a single group. This is the single source of truth
 * for all balance views -- group balances, person balances, and direct
 * tabs are all derived from it, since a "direct tab" is just an expense
 * with no groupId feeding into the same global ledger.
 */
export async function buildLedger(options: LedgerOptions = {}): Promise<Map<string, Map<string, Decimal>>> {
  const homeCurrency = await getHomeCurrency();
  const rates = await getExchangeRates();
  const ledger = new Map<string, Map<string, Decimal>>();

  const expenses = await prisma.expense.findMany({
    where: {
      deletedAt: null,
      status: "POSTED",
      ...(options.groupId ? { groupId: options.groupId } : {}),
    },
    include: { payments: true, splits: true },
  });

  for (const expense of expenses) {
    const nets = new Map<string, Decimal>();
    for (const payment of expense.payments) {
      const amt = toHome(new Decimal(payment.amount.toString()), expense.currency, homeCurrency, rates);
      nets.set(payment.personId, (nets.get(payment.personId) ?? new Decimal(0)).plus(amt));
    }
    for (const split of expense.splits) {
      const amt = toHome(new Decimal(split.amount.toString()), expense.currency, homeCurrency, rates);
      nets.set(split.personId, (nets.get(split.personId) ?? new Decimal(0)).minus(amt));
    }
    for (const debt of settleNets(nets)) {
      addDebt(ledger, debt.debtorId, debt.creditorId, debt.amount);
    }
  }

  const settlements = await prisma.settlement.findMany({
    where: {
      deletedAt: null,
      ...(options.groupId ? { groupId: options.groupId } : {}),
    },
  });

  for (const settlement of settlements) {
    const amt = toHome(new Decimal(settlement.amount.toString()), settlement.currency, homeCurrency, rates);
    // paying down a debt to `to` is equivalent to `to` now owing `from` that amount
    addDebt(ledger, settlement.toPersonId, settlement.fromPersonId, amt);
  }

  return ledger;
}

/** Nets ledger[A][B] against ledger[B][A] into a single signed pairwise balance per pair. */
export function netPairwise(ledger: Map<string, Map<string, Decimal>>): Debt[] {
  const seen = new Set<string>();
  const result: Debt[] = [];

  for (const [debtorId, row] of ledger) {
    for (const creditorId of row.keys()) {
      const pairKey = [debtorId, creditorId].sort().join("::");
      if (seen.has(pairKey)) continue;
      seen.add(pairKey);

      const forward = ledger.get(debtorId)?.get(creditorId) ?? new Decimal(0);
      const backward = ledger.get(creditorId)?.get(debtorId) ?? new Decimal(0);
      const net = forward.minus(backward);

      if (net.gt(0)) result.push({ debtorId, creditorId, amount: net });
      else if (net.lt(0)) result.push({ debtorId: creditorId, creditorId: debtorId, amount: net.abs() });
    }
  }

  return result;
}

export type PersonBalance = { counterpartyId: string; netOwedToYou: Decimal };

/** Per-counterparty balances for one person, across every group and direct tab combined. */
export async function getPersonBalances(personId: string): Promise<PersonBalance[]> {
  const ledger = await buildLedger();
  const pairwise = netPairwise(ledger);

  return pairwise
    .filter((d) => d.debtorId === personId || d.creditorId === personId)
    .map((d) => ({
      counterpartyId: d.debtorId === personId ? d.creditorId : d.debtorId,
      netOwedToYou: d.debtorId === personId ? d.amount.neg() : d.amount,
    }));
}

/** Single number: positive = you are owed net overall, negative = you owe net overall. */
export function sumNetBalance(balances: PersonBalance[]): Decimal {
  return balances.reduce((sum, b) => sum.plus(b.netOwedToYou), new Decimal(0));
}

/** Simplified minimum-transaction debts for a group, using only that group's members and activity. */
export async function getGroupSimplifiedDebts(groupId: string): Promise<Debt[]> {
  const ledger = await buildLedger({ groupId });
  const pairwise = netPairwise(ledger);

  const nets = new Map<string, Decimal>();
  for (const d of pairwise) {
    nets.set(d.debtorId, (nets.get(d.debtorId) ?? new Decimal(0)).minus(d.amount));
    nets.set(d.creditorId, (nets.get(d.creditorId) ?? new Decimal(0)).plus(d.amount));
  }

  return settleNets(nets);
}

/** Net balance between exactly two people, across all groups and direct entries -- the "direct tab" view. */
export async function getPairBalance(personAId: string, personBId: string): Promise<Decimal> {
  const balances = await getPersonBalances(personAId);
  const withB = balances.find((b) => b.counterpartyId === personBId);
  return withB?.netOwedToYou ?? new Decimal(0);
}
