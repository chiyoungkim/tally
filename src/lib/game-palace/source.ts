import { DEFAULT_GP_BASE_URL } from "./config";

/** Kinds Game Palace sends in `gp=<kind>:<id>`. Only stays and events are "trips" with a GP trip endpoint. */
export const GP_KINDS = ["stay", "event", "grocery", "restock", "chore"] as const;
export type GpKind = (typeof GP_KINDS)[number];
export const isTripKind = (k: string): k is "stay" | "event" => k === "stay" || k === "event";

const ID_RE = /^[A-Za-z0-9_.:+\-]{1,150}$/;

/** Validates a "<kind>:<id>" reference (splitting at the FIRST colon; ids may contain more). Null if malformed. */
export function parseGameSource(value: string | null | undefined): { kind: GpKind; id: string } | null {
  if (!value) return null;
  const i = value.indexOf(":");
  if (i < 1) return null;
  const kind = value.slice(0, i);
  const id = value.slice(i + 1);
  if (!(GP_KINDS as readonly string[]).includes(kind) || !ID_RE.test(id)) return null;
  return { kind: kind as GpKind, id };
}

/** Event ids are "<eventId>-<occurrenceStartISO>". The occurrence starts at the first "-YYYY-MM-DDT". */
export function splitEventId(id: string): { eventId: string; occurrence: string | null } {
  const m = id.match(/^(.+?)-(\d{4}-\d{2}-\d{2}T.+)$/);
  return m ? { eventId: m[1], occurrence: m[2] } : { eventId: id, occurrence: null };
}

/**
 * Where to send the user in Game Palace. Stays -> /my-stays/<id>; events -> /welcome/events/<eventId>?o=<occurrence>.
 * Other kinds (grocery, restock, chore) have no page we link to: null.
 */
export function gameSourceUrl(baseUrl: string | undefined, source: string | null | undefined): string | null {
  const ref = parseGameSource(source);
  if (!ref) return null;
  const base = (baseUrl || DEFAULT_GP_BASE_URL).replace(/\/+$/, "");
  if (ref.kind === "stay") return `${base}/my-stays/${encodeURIComponent(ref.id)}`;
  if (ref.kind === "event") {
    const { eventId, occurrence } = splitEventId(ref.id);
    return `${base}/welcome/events/${encodeURIComponent(eventId)}${occurrence ? `?o=${encodeURIComponent(occurrence)}` : ""}`;
  }
  return null;
}

/** Value to persist on a new expense from the form's hidden `gpSource` field: only a valid reference, never on edits. */
export function pickGameSource(raw: unknown, isEdit: boolean): string | null {
  return !isEdit && typeof raw === "string" && parseGameSource(raw) ? raw : null;
}
