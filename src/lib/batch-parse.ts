import { CATEGORIES, CATEGORY_LABELS } from "./categories";
import { guessCategory } from "./auto-category";
import type { Category } from "@prisma/client";

export type ParsedRow = {
  date: string; // yyyy-mm-dd
  description: string;
  amount: string;
  withText: string;
  category: Category;
};

const HEADER_HINTS = ["date", "description", "amount", "with", "category", "who", "person"];

function splitLine(line: string): string[] {
  if (line.includes("\t")) return line.split("\t");
  return line.split(",");
}

function parseDate(text: string): string {
  const trimmed = text.trim();
  const parsed = new Date(trimmed);
  if (trimmed && !isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function parseAmount(text: string): string {
  const cleaned = text.replace(/[^0-9.-]/g, "");
  const value = parseFloat(cleaned);
  return isNaN(value) ? "" : value.toFixed(2);
}

function parseCategory(text: string, description: string): Category {
  const needle = text.trim().toLowerCase();
  const explicit = CATEGORIES.find((c) => CATEGORY_LABELS[c].toLowerCase() === needle || c.toLowerCase() === needle);
  if (explicit) return explicit;
  return guessCategory(description) ?? "OTHER";
}

/**
 * Parses pasted spreadsheet text (tab-separated from Excel/Sheets, or
 * comma-separated as a fallback) into rows. Expects columns in order:
 * Date, Description, Amount, With [, Category]. A header row is detected
 * and skipped automatically.
 */
export function parseBatchText(text: string): ParsedRow[] {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const rows: ParsedRow[] = [];

  for (const line of lines) {
    const cells = splitLine(line).map((c) => c.trim());
    if (cells.length < 4) continue;

    const isHeader = cells.some((c) => HEADER_HINTS.includes(c.toLowerCase()));
    if (isHeader && rows.length === 0) continue;

    const [dateText, description, amountText, withText, categoryText] = cells;
    rows.push({
      date: parseDate(dateText),
      description: description || "Expense",
      amount: parseAmount(amountText),
      withText: withText || "",
      category: parseCategory(categoryText ?? "", description),
    });
  }

  return rows;
}
