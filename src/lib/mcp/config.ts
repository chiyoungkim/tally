/** Public base URL of this deployment; the OAuth issuer and the connector resource are derived from it. */
export const DEFAULT_APP_URL = "https://tally.chiyoung.kim";

export function appUrl(): string {
  return (process.env.APP_URL?.trim() || DEFAULT_APP_URL).replace(/\/+$/, "");
}
