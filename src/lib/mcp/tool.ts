import type { z } from "zod";
import Decimal from "decimal.js";

/** A message safe to show Claude (and the person) when a tool cannot do what was asked. */
export class ToolError extends Error {}

/** Written by the server wrapper into the audit row (duplicate protection looks these up later). */
export interface WriteMark {
  idempotencyKey?: string | null;
  payloadHash?: string | null;
  resultId?: string | null;
}

export interface Ctx {
  personId: string;
  personName: string;
  baseCurrency: string;
  now: Date;
  mark: WriteMark;
}

export interface Annotations { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean }

export interface ToolDef<S extends z.ZodRawShape = z.ZodRawShape> {
  name: string;
  title: string;
  description: string;
  input: S;
  write: boolean;
  annotations: Annotations;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  run: (args: any, ctx: Ctx) => Promise<unknown>;
}

const READ: Annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export function readTool<S extends z.ZodRawShape>(d: {
  name: string;
  title: string;
  description: string;
  input: S;
  run: (args: z.infer<z.ZodObject<S>>, ctx: Ctx) => Promise<unknown>;
}): ToolDef<S> {
  return { ...d, write: false, annotations: READ };
}

/** Writes add records but never edit or delete (those tools are not exposed), so destructiveHint is false. */
export function writeTool<S extends z.ZodRawShape>(d: {
  name: string;
  title: string;
  description: string;
  input: S;
  run: (args: z.infer<z.ZodObject<S>>, ctx: Ctx) => Promise<unknown>;
}): ToolDef<S> {
  return { ...d, write: true, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } };
}

/* ---------------- formatting ---------------- */

/** Amounts are always decimal strings with two places, never floats. */
export const money = (d: Decimal | string | number) => new Decimal(d).toFixed(2);

const HUMAN = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", year: "numeric", month: "short", day: "numeric" });

/** Expense and settlement dates are calendar days stored as UTC midnight: ISO date plus a human label. */
export const day = (d: Date) => ({ date: d.toISOString().slice(0, 10), human: HUMAN.format(d) });

/** A moment in time (created/last used): full ISO plus a human label. */
export const moment = (d: Date | null | undefined) => (d ? { iso: d.toISOString(), human: `${HUMAN.format(d)} ${d.toISOString().slice(11, 16)} UTC` } : null);

export function parseDay(raw: string, what = "date"): Date {
  const s = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new ToolError(`${what} must be a date like 2026-11-24.`);
  const d = new Date(s);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new ToolError(`"${raw}" is not a valid ${what}.`);
  return d;
}

export const todayKey = (now: Date) => now.toISOString().slice(0, 10);

export const AMOUNT_PATTERN = /^\d{1,9}(\.\d{1,2})?$/;
