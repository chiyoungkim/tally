import { encryptField, decryptField } from "./crypto";

/**
 * Per-model helpers that sit at the Prisma read/write boundary. Every sensitive field is stored
 * only as ciphertext (`*Enc` columns) -- the plaintext columns that existed during the
 * expand/migrate/contract rollout have been dropped. Decrypted amount fields come back as plain
 * strings (not Prisma.Decimal); every consumer in this codebase already does
 * `new Decimal(x.amount.toString())` or `.toString()`, both of which work identically on a string.
 */

function encOpt(value: string | null | undefined, groupId: string): string | null {
  return value == null ? null : encryptField(value, groupId);
}

function decOpt(enc: string | null, groupId: string): string | null {
  return enc ? decryptField(enc, groupId) : null;
}

// --- Expense ---

export type ExpensePlainFields = {
  description: string;
  amount: string;
  taxAmount?: string | null;
  tipAmount?: string | null;
  receiptUrl?: string | null;
  notes?: string | null;
  occasion?: string | null;
};

export function encryptExpenseFields(groupId: string, f: ExpensePlainFields) {
  return {
    descriptionEnc: encryptField(f.description, groupId),
    amountEnc: encryptField(f.amount, groupId),
    taxAmountEnc: encOpt(f.taxAmount, groupId),
    tipAmountEnc: encOpt(f.tipAmount, groupId),
    receiptUrlEnc: encOpt(f.receiptUrl, groupId),
    notesEnc: encOpt(f.notes, groupId),
    occasionEnc: encOpt(f.occasion, groupId),
  };
}

type RawExpense = {
  groupId: string;
  descriptionEnc: string;
  amountEnc: string;
  taxAmountEnc: string | null;
  tipAmountEnc: string | null;
  receiptUrlEnc: string | null;
  notesEnc: string | null;
  occasionEnc: string | null;
};

export function decryptExpense<T extends RawExpense>(
  e: T,
): T & { description: string; amount: string; taxAmount: string | null; tipAmount: string | null; receiptUrl: string | null; notes: string | null; occasion: string | null } {
  return {
    ...e,
    description: decryptField(e.descriptionEnc, e.groupId),
    amount: decryptField(e.amountEnc, e.groupId),
    taxAmount: decOpt(e.taxAmountEnc, e.groupId),
    tipAmount: decOpt(e.tipAmountEnc, e.groupId),
    receiptUrl: decOpt(e.receiptUrlEnc, e.groupId),
    notes: decOpt(e.notesEnc, e.groupId),
    occasion: decOpt(e.occasionEnc, e.groupId),
  };
}

// --- ExpensePayment / ExpenseSplit / ExpenseItem (keyed by the parent Expense's groupId) ---

export function encryptPaymentFields(groupId: string, amount: string) {
  return { amountEnc: encryptField(amount, groupId) };
}

export function decryptPayment<T extends { amountEnc: string }>(p: T, groupId: string): T & { amount: string } {
  return { ...p, amount: decryptField(p.amountEnc, groupId) };
}

export function encryptSplitFields(groupId: string, amount: string, shareValue?: string | null) {
  return { amountEnc: encryptField(amount, groupId), shareValueEnc: encOpt(shareValue, groupId) };
}

export function decryptSplit<T extends { amountEnc: string; shareValueEnc: string | null }>(
  s: T,
  groupId: string,
): T & { amount: string; shareValue: string | null } {
  return {
    ...s,
    amount: decryptField(s.amountEnc, groupId),
    shareValue: decOpt(s.shareValueEnc, groupId),
  };
}

export function encryptItemFields(groupId: string, description: string, amount: string) {
  return { descriptionEnc: encryptField(description, groupId), amountEnc: encryptField(amount, groupId) };
}

export function decryptItem<T extends { descriptionEnc: string; amountEnc: string }>(
  i: T,
  groupId: string,
): T & { description: string; amount: string } {
  return {
    ...i,
    description: decryptField(i.descriptionEnc, groupId),
    amount: decryptField(i.amountEnc, groupId),
  };
}

// --- Settlement ---

export function encryptSettlementFields(groupId: string, amount: string, note?: string | null) {
  return { amountEnc: encryptField(amount, groupId), noteEnc: encOpt(note, groupId) };
}

export function decryptSettlement<T extends { groupId: string; amountEnc: string; noteEnc: string | null }>(
  s: T,
): T & { amount: string; note: string | null } {
  return {
    ...s,
    amount: decryptField(s.amountEnc, s.groupId),
    note: decOpt(s.noteEnc, s.groupId),
  };
}

// --- RecurringExpense ---

export function encryptRecurringFields(groupId: string, description: string, amount: string, splitTemplate: unknown) {
  return {
    descriptionEnc: encryptField(description, groupId),
    amountEnc: encryptField(amount, groupId),
    splitTemplateEnc: encryptField(JSON.stringify(splitTemplate), groupId),
  };
}

export function decryptRecurring<
  T extends { groupId: string; descriptionEnc: string; amountEnc: string; splitTemplateEnc: string },
>(r: T): T & { description: string; amount: string; splitTemplate: unknown } {
  return {
    ...r,
    description: decryptField(r.descriptionEnc, r.groupId),
    amount: decryptField(r.amountEnc, r.groupId),
    splitTemplate: JSON.parse(decryptField(r.splitTemplateEnc, r.groupId)),
  };
}

// --- AuditLog (keyed by the entity's group -- resolved by the caller, since AuditLog itself
// carries no groupId; PERSON-entity entries have no group and stay plaintext) ---

export function encryptAuditChanges(groupId: string, changes: unknown) {
  return { changesEnc: encryptField(JSON.stringify(changes), groupId) };
}

export function decryptAuditChanges<T extends { changes: unknown; changesEnc: string | null }>(
  entry: T,
  groupId: string | null,
): T {
  if (!entry.changesEnc || !groupId) return entry;
  return { ...entry, changes: JSON.parse(decryptField(entry.changesEnc, groupId)) };
}
