import { parseGameSource, type GpKind } from "./source";

export type DeepLinkParams = {
  gp?: string;
  occasion?: string;
  date?: string;
  amount?: string;
  people?: string;
  names?: string;
};

/** Splits "<kind>:<id>" at the FIRST colon (event ids contain more colons). Accepts every kind GP sends. */
export function parseGpRef(gp: string | undefined): { kind: GpKind; id: string } | null {
  return parseGameSource(gp);
}

export const csv = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

