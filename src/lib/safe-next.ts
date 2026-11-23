/**
 * Where to send someone after sign-in. Only the OAuth consent page is allowed (the connector flow sends people through
 * /login and back); anything else falls back to the home page, so this can never become an open redirect.
 */
export function safeNext(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  if (!raw.startsWith("/oauth/authorize?") || raw.startsWith("//") || raw.includes("\\") || /[\r\n]/.test(raw)) return "/";
  return raw;
}
