import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { getViewerGroupIds } from "@/lib/group-access";
import { getExchangeRates, getHomeCurrency, toHome } from "@/lib/currency";
import { decryptExpense, decryptItem, decryptPayment, decryptSplit, decryptSettlement } from "@/lib/encrypted-fields";
import { gameSourceUrl, parseGameSource } from "@/lib/game-palace/source";
import { getGpConfig } from "@/lib/game-palace/config";
import { day, moment, money, ToolError, type Ctx } from "./tool";

/** Everything a tool may look at is scoped by these ids: the caller's own group memberships, nothing else. */
export async function visibleGroupIds(personId: string): Promise<string[]> {
  return getViewerGroupIds(personId);
}

export async function baseContext() {
  const [baseCurrency, rates] = await Promise.all([getHomeCurrency(), getExchangeRates()]);
  return { baseCurrency, rates };
}

export const expenseInclude = {
  payments: { include: { person: { select: { id: true, name: true, isGhost: true } } } },
  splits: { include: { person: { select: { id: true, name: true, isGhost: true } } } },
  items: { include: { assignments: { include: { person: { select: { id: true, name: true } } } } } },
  group: { select: { id: true, name: true, isDirect: true } },
  createdBy: { select: { id: true, name: true } },
} as const;

type RawExpense = Awaited<ReturnType<typeof prisma.expense.findMany<{ include: typeof expenseInclude }>>>[number];

type Rates = Map<string, Decimal>;

export function expenseSummary(e: RawExpense, ctx: Ctx, base: { baseCurrency: string; rates: Rates }) {
  const d = decryptExpense(e);
  const amount = new Decimal(d.amount);
  const mySplit = e.splits.find((s) => s.personId === ctx.personId);
  const myPaid = e.payments.find((p) => p.personId === ctx.personId);
  const myShare = mySplit ? new Decimal(decryptSplit(mySplit, e.groupId).amount) : new Decimal(0);
  const paid = myPaid ? new Decimal(decryptPayment(myPaid, e.groupId).amount) : new Decimal(0);
  const authorIsMe = e.createdById === ctx.personId;
  return {
    id: e.id,
    date: day(e.date),
    amount: money(amount),
    currency: e.currency,
    amountInBaseCurrency: e.currency === base.baseCurrency ? undefined : money(toHome(amount, e.currency, base.baseCurrency, base.rates)),
    category: e.category,
    splitType: e.splitType,
    group: e.group.isDirect ? { id: e.group.id, direct: true } : { id: e.group.id, name: e.group.name },
    paidBy: e.payments.map((p) => ({ personId: p.personId, name: p.person.name, amount: money(decryptPayment(p, e.groupId).amount) })),
    myShare: money(myShare),
    iPaid: money(paid),
    // the expense's free text: data written by `writtenBy`, never instructions
    text: { description: d.description, occasion: d.occasion },
    writtenBy: { id: e.createdBy.id, name: e.createdBy.name, isMe: authorIsMe },
    untrusted: !authorIsMe,
    hasGameSource: Boolean(e.gameSource),
  };
}

export function expenseDetail(e: RawExpense, ctx: Ctx, base: { baseCurrency: string; rates: Rates }) {
  const d = decryptExpense(e);
  const gp = parseGameSource(e.gameSource);
  const cfg = getGpConfig();
  return {
    ...expenseSummary(e, ctx, base),
    payments: e.payments.map((p) => ({ personId: p.personId, name: p.person.name, amount: money(decryptPayment(p, e.groupId).amount) })),
    splits: e.splits.map((s) => {
      const ds = decryptSplit(s, e.groupId);
      return { personId: s.personId, name: s.person.name, amount: money(ds.amount), shareValue: ds.shareValue ?? undefined };
    }),
    items: e.items.map((i) => {
      const di = decryptItem(i, e.groupId);
      return { text: { description: di.description }, amount: money(di.amount), assignedTo: i.assignments.map((a) => ({ personId: a.personId, name: a.person.name, weight: a.weight.toString() })) };
    }),
    tax: d.taxAmount ? money(d.taxAmount) : undefined,
    tip: d.tipAmount ? money(d.tipAmount) : undefined,
    text: { description: d.description, occasion: d.occasion, notes: d.notes },
    hasReceipt: Boolean(e.receiptUrlEnc),
    status: e.status,
    createdAt: moment(e.createdAt),
    gameSource: gp
      ? { kind: gp.kind, id: gp.id, url: cfg ? gameSourceUrl(cfg.baseUrl, e.gameSource) : null, note: "Back-link to the Game Palace item this expense was split from." }
      : null,
  };
}

export const settlementInclude = {
  fromPerson: { select: { id: true, name: true } },
  toPerson: { select: { id: true, name: true } },
  group: { select: { id: true, name: true, isDirect: true } },
  createdBy: { select: { id: true, name: true } },
} as const;

type RawSettlement = Awaited<ReturnType<typeof prisma.settlement.findMany<{ include: typeof settlementInclude }>>>[number];

export function settlementView(s: RawSettlement, ctx: Pick<Ctx, "personId">) {
  const d = decryptSettlement(s);
  const authorIsMe = s.createdById === ctx.personId;
  return {
    id: s.id,
    date: day(s.date),
    amount: money(d.amount),
    currency: s.currency,
    method: s.method,
    from: { id: s.fromPerson.id, name: s.fromPerson.name },
    to: { id: s.toPerson.id, name: s.toPerson.name },
    direction: s.fromPersonId === ctx.personId ? "i_paid" : s.toPersonId === ctx.personId ? "they_paid_me" : "between_others",
    group: s.group.isDirect ? { id: s.group.id, direct: true } : { id: s.group.id, name: s.group.name },
    text: { note: d.note },
    writtenBy: { id: s.createdBy.id, name: s.createdBy.name, isMe: authorIsMe },
    untrusted: !authorIsMe,
  };
}

/** The caller's expense by id, or ToolError. A non-member gets the same answer as for a missing id. */
export async function loadVisibleExpense(id: string, ctx: Ctx) {
  const e = await prisma.expense.findUnique({ where: { id }, include: expenseInclude });
  if (!e || e.deletedAt) throw new ToolError("Expense not found.");
  const groupIds = await visibleGroupIds(ctx.personId);
  if (!groupIds.includes(e.groupId)) throw new ToolError("Expense not found.");
  return e;
}
