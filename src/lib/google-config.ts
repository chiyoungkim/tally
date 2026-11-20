/** Google sign-in is only offered when both env vars are set (so the app still works without them). */
export const googleEnabled = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
