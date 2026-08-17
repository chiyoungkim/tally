import Decimal from "decimal.js";

/**
 * Largest-remainder method: distributes totalCents among participants
 * proportional to their weights, rounding to whole cents so the parts sum
 * back to exactly totalCents. Ties broken deterministically by id so
 * recomputation is stable.
 */
function distributeByWeights(totalCents: number, weights: Map<string, Decimal>): Map<string, number> {
  const totalWeight = Array.from(weights.values()).reduce((s, w) => s.plus(w), new Decimal(0));
  const result = new Map<string, number>();
  if (totalWeight.lte(0)) return result;

  let allocated = 0;
  const entries = Array.from(weights.entries()).map(([id, w]) => {
    const exact = w.div(totalWeight).times(totalCents);
    const floor = exact.floor();
    allocated += floor.toNumber();
    return { id, floor: floor.toNumber(), frac: exact.minus(floor) };
  });

  let remainder = totalCents - allocated;
  entries.sort((a, b) => b.frac.cmp(a.frac) || a.id.localeCompare(b.id));

  for (const e of entries) result.set(e.id, e.floor);
  for (let i = 0; i < entries.length && remainder > 0; i++, remainder--) {
    result.set(entries[i].id, (result.get(entries[i].id) ?? 0) + 1);
  }

  return result;
}

function centsToDecimalMap(cents: Map<string, number>): Map<string, Decimal> {
  return new Map(Array.from(cents.entries()).map(([id, c]) => [id, new Decimal(c).div(100)]));
}

/** Equal split among participants. */
export function equalSplit(totalAmount: Decimal, participantIds: string[]): Map<string, Decimal> {
  const weights = new Map(participantIds.map((id) => [id, new Decimal(1)]));
  const totalCents = totalAmount.times(100).round().toNumber();
  return centsToDecimalMap(distributeByWeights(totalCents, weights));
}

/** Split by ratio/shares, e.g. 2:1 -> {a: 2, b: 1}. */
export function sharesSplit(totalAmount: Decimal, shares: Map<string, Decimal>): Map<string, Decimal> {
  const totalCents = totalAmount.times(100).round().toNumber();
  return centsToDecimalMap(distributeByWeights(totalCents, shares));
}

/** Split by percentage; percentages should sum to 100 (validated by the caller). */
export function percentageSplit(totalAmount: Decimal, percentages: Map<string, Decimal>): Map<string, Decimal> {
  return sharesSplit(totalAmount, percentages);
}

export type ExpenseItemInput = {
  amount: Decimal;
  assignedPersonIds: string[];
};

/**
 * Itemized split: each item's cost is split equally among the people it's
 * assigned to, then tax/tip are distributed proportionally to each
 * person's share of the pre-tax subtotal.
 */
export function itemizedSplit(
  items: ExpenseItemInput[],
  taxAmount: Decimal,
  tipAmount: Decimal,
): Map<string, Decimal> {
  const subtotalCents = new Map<string, number>();

  for (const item of items) {
    if (item.assignedPersonIds.length === 0) continue;
    const weights = new Map(item.assignedPersonIds.map((id) => [id, new Decimal(1)]));
    const itemCents = distributeByWeights(item.amount.times(100).round().toNumber(), weights);
    for (const [id, cents] of itemCents) {
      subtotalCents.set(id, (subtotalCents.get(id) ?? 0) + cents);
    }
  }

  const extrasCents = taxAmount.plus(tipAmount).times(100).round().toNumber();
  const subtotalWeights = centsToDecimalMap(subtotalCents);
  const extrasSplit = extrasCents > 0 ? distributeByWeights(extrasCents, subtotalWeights) : new Map<string, number>();

  const result = new Map<string, number>();
  for (const [id, cents] of subtotalCents) {
    result.set(id, cents + (extrasSplit.get(id) ?? 0));
  }

  return centsToDecimalMap(result);
}

export function sumDecimals(values: Iterable<Decimal>): Decimal {
  let sum = new Decimal(0);
  for (const v of values) sum = sum.plus(v);
  return sum;
}
