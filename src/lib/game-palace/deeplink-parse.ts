export type DeepLinkParams = {
  gp?: string;
  occasion?: string;
  date?: string;
  amount?: string;
  people?: string;
  names?: string;
};

/** Splits "<kind>:<id>" at the FIRST colon (event ids contain more colons). */
export function parseGpRef(gp: string | undefined): { kind: "stay" | "event"; id: string } | null {
  if (!gp) return null;
  const i = gp.indexOf(":");
  const kind = gp.slice(0, i);
  const id = gp.slice(i + 1);
  return (kind === "stay" || kind === "event") && id ? { kind, id } : null;
}

export const csv = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

