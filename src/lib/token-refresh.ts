export const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

export type PersonSnapshot = {
  id: string;
  name: string;
  email: string | null;
  role: "ADMIN" | "MEMBER";
  archivedAt: Date | null;
  isGhost: boolean;
  /** No usable password: passwordHash is null, or a Google account is linked. */
  passwordRetired: boolean;
};

type TokenLike = {
  id?: unknown;
  role?: unknown;
  name?: unknown;
  email?: unknown;
  checkedAt?: unknown;
  method?: unknown;
  [key: string]: unknown;
};

export type SnapshotCache = Map<string, { at: number; snap: PersonSnapshot | null }>;

/**
 * Re-reads the person's role/name/archived state from the DB at most every REFRESH_INTERVAL_MS.
 * Returns null (=> Auth.js clears the session) when the person is gone, archived or a ghost, or
 * when a password ("credentials") session outlives the password (Google was linked).
 *
 * `checkedAt` lives on the token, but Server Components can't write the session cookie, so the
 * bumped timestamp often doesn't persist between requests. `cache` (module-level, per server
 * instance) keeps the number of DB reads bounded anyway; it stamps the token with the time of the
 * actual read, so staleness never exceeds the interval.
 *
 * A DB error keeps the existing token (don't lock everyone out during a blip).
 */
export async function refreshToken<T extends TokenLike>(
  token: T,
  deps: {
    now: number;
    fetchPerson: (id: string) => Promise<PersonSnapshot | null>;
    cache?: SnapshotCache;
  },
): Promise<T | null> {
  const { now, fetchPerson, cache } = deps;
  const id = typeof token.id === "string" ? token.id : null;
  if (!id) return null;

  if (typeof token.checkedAt === "number" && now - token.checkedAt < REFRESH_INTERVAL_MS) {
    return token;
  }

  let entry = cache?.get(id);
  if (!entry || now - entry.at >= REFRESH_INTERVAL_MS) {
    try {
      entry = { at: now, snap: await fetchPerson(id) };
    } catch (error) {
      console.error("Session refresh failed; keeping existing session", error);
      return token;
    }
    if (cache) {
      if (cache.size > 500) cache.clear();
      cache.set(id, entry);
    }
  }

  const snap = entry.snap;
  if (!snap || snap.archivedAt || snap.isGhost) return null;
  // Password sessions die once the password is retired (Google linked). Sessions minted before
  // this field existed have no method, so they are treated as password sessions too (one re-login).
  if (token.method !== "google" && snap.passwordRetired) return null;

  return { ...token, role: snap.role, name: snap.name, email: snap.email, checkedAt: entry.at };
}
