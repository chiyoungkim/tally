export const DEFAULT_GP_BASE_URL = "https://game-palace.chiyoung.kim";

/** null when the integration isn't configured (secret unset): every feature hides, endpoints 404. */
export function getGpConfig(): { baseUrl: string; secret: string } | null {
  const secret = process.env.GAME_PALACE_LINK_SECRET;
  if (!secret) return null;
  const baseUrl = (process.env.GAME_PALACE_BASE_URL || DEFAULT_GP_BASE_URL).replace(/\/+$/, "");
  return { baseUrl, secret };
}

export const gpConfigured = () => getGpConfig() !== null;
