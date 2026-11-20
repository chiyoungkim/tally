import type { Category } from "@prisma/client";
import type { ExpenseFormInitial } from "@/app/(app)/expenses/new/expense-form";
import { guessCategory } from "@/lib/auto-category";

export type GroupLite = {
  id: string;
  name: string;
  memberIds: string[];
  defaultSplitType: "EQUAL" | "PERCENTAGE" | "SHARES";
  defaultSplitValues: Record<string, string>;
};

export type GroupPlan =
  | { kind: "solo"; groupId: null }
  | { kind: "direct"; groupId: null }
  | { kind: "keep" | "covering"; groupId: string; groupName: string }
  /** Three or more people who aren't all in one group: the user must create/choose a group. */
  | { kind: "needs_group"; groupId: null };

/**
 * Expenses need a group (or exactly two people for a direct tab), and everyone in the split must
 * be able to be in it. Prefer the already-chosen group if it covers everyone, else the smallest
 * group that does, else a direct split for two people, else ask the user to create a group.
 */
export function planGroup(participantIds: string[], groups: GroupLite[], preferredGroupId?: string | null): GroupPlan {
  if (participantIds.length <= 1) return { kind: "solo", groupId: null };
  const covers = (g: GroupLite) => participantIds.every((id) => g.memberIds.includes(id));
  const preferred = preferredGroupId ? groups.find((g) => g.id === preferredGroupId) : undefined;
  if (preferred && covers(preferred)) return { kind: "keep", groupId: preferred.id, groupName: preferred.name };
  const covering = groups.filter(covers).sort((a, b) => a.memberIds.length - b.memberIds.length)[0];
  if (covering) return { kind: "covering", groupId: covering.id, groupName: covering.name };
  if (participantIds.length === 2) return { kind: "direct", groupId: null };
  return { kind: "needs_group", groupId: null };
}

export const isoDay = (iso: string): string | null => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null);
/** Expense date for a trip: GP's house-timezone `localDate` when valid, else the UTC day of `start`. */
export function tripDate(trip: { start: string; localDate?: string | null }): string | null {
  if (trip.localDate && /^\d{4}-\d{2}-\d{2}$/.test(trip.localDate)) return trip.localDate;
  return isoDay(trip.start);
}
export const cleanAmount = (v: string | null | undefined): string =>
  v && /^\d{1,9}(\.\d{1,2})?$/.test(v.trim()) ? v.trim() : "";

/** Builds the new-expense form's initial values from a Game Palace trip. Never saves anything. */
export function buildGpInitial(opts: {
  title: string;
  date: string | null; // YYYY-MM-DD
  amount?: string;
  participantIds: string[]; // matched Tally people, may include the current user
  groups: GroupLite[];
  currentUserId: string;
  homeCurrency: string;
  preferredGroupId?: string | null;
}): { initial: ExpenseFormInitial; plan: GroupPlan } {
  const participantIds = [opts.currentUserId, ...opts.participantIds.filter((id) => id !== opts.currentUserId)];
  const plan = planGroup(participantIds, opts.groups, opts.preferredGroupId);
  const group = plan.groupId ? opts.groups.find((g) => g.id === plan.groupId) : undefined;

  // Group default splits only make sense when the split covers exactly the group's members.
  const sameAsGroup = group && group.memberIds.length === participantIds.length;
  const splitType = sameAsGroup ? group.defaultSplitType : "EQUAL";
  const amount = opts.amount ?? "";

  const initial: ExpenseFormInitial = {
    description: "",
    amount,
    currency: opts.homeCurrency,
    date: opts.date ?? new Date().toISOString().slice(0, 10),
    category: (guessCategory(opts.title) ?? "OTHER") as Category,
    groupId: plan.groupId,
    participantIds,
    payers: [{ personId: opts.currentUserId, amount }],
    splitType,
    exactAmounts: {},
    percentages: sameAsGroup && splitType === "PERCENTAGE" ? group.defaultSplitValues : {},
    shares: sameAsGroup && splitType === "SHARES" ? group.defaultSplitValues : {},
    items: [],
    taxAmount: "",
    tipAmount: "",
    notes: "",
    occasion: opts.title,
  };
  return { initial, plan };
}
