/** Error codes surfaced on /login?error=... (sign-in) and /account?google_error=... (linking). */
export const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google_unverified: "Google says this email address is not verified, so it can't be used to sign in.",
  google_no_account:
    "No Tally account uses this Google email. Sign in with your password and link Google from your Account page, or ask an admin.",
  google_inactive: "This Tally account is no longer active. Ask an admin if you think that's a mistake.",
  google_ambiguous:
    "More than one Tally account matches this Google email. Ask an admin to sort it out.",
  google_already_linked_elsewhere:
    "That Google account is already linked to a different Tally account.",
  google_person_has_other:
    "This Tally account is already linked to a different Google account. Unlink it from your Account page first.",
  google_link_expired:
    "The link request expired or your session changed. Start again from your Account page.",
  google_failed: "Google sign-in didn't complete. Please try again.",
};

/** Auth.js's own error codes (OAuth failures, misconfiguration, etc.) all become one friendly message. */
export function describeAuthError(code: string | undefined | null): string | null {
  if (!code) return null;
  if (code in GOOGLE_ERROR_MESSAGES) return GOOGLE_ERROR_MESSAGES[code];
  if (code === "CredentialsSignin") return "Invalid email or password.";
  return GOOGLE_ERROR_MESSAGES.google_failed;
}

/** Shown under the password form: generic on purpose, so it reveals nothing about which emails exist. */
export const GOOGLE_LOGIN_HINT = "Linked your Google account? Use Continue with Google.";
