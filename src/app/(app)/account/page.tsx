import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { ClaudeConnector } from "./claude-connector";
import { ProfileForm } from "./profile-form";
import { PasswordForm } from "./password-form";
import { PaymentHandlesForm } from "./payment-handles-form";
import { SignInMethods } from "./sign-in-methods";
import { googleEnabled } from "@/lib/google-config";
import { emailFromIdToken } from "@/lib/google-auth";
import { describeAuthError } from "@/lib/auth-errors";

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ google?: string; google_error?: string }>;
}) {
  const { google, google_error } = await searchParams;
  const user = await requireUser();
  const person = await prisma.person.findUnique({ where: { id: user.id } });
  if (!person) redirect("/login");
  const googleAccount = await prisma.account.findFirst({
    where: { userId: person.id, provider: "google" },
  });
  const googleMessage =
    google === "linked"
      ? "Google account linked. Your password has been retired; sign in with Continue with Google from now on."
      : google === "unlinked"
        ? "Google account unlinked. Your new password is active."
        : null;
  const googleError = describeAuthError(google_error);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold">Account</h1>
      <p className="mt-1 text-sm text-muted-foreground">Manage how you sign in, your name, email, and password.</p>

      <div className="mt-6">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Sign-in methods</h2>
        {googleMessage && (
          <p role="status" className="mb-2 rounded-md border border-emerald-600/30 bg-emerald-600/10 p-3 text-sm">
            {googleMessage}
          </p>
        )}
        {googleError && (
          <p role="alert" className="mb-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {googleError}
          </p>
        )}
        <SignInMethods
          hasPassword={Boolean(person.passwordHash)}
          googleLinked={Boolean(googleAccount)}
          googleEmail={emailFromIdToken(googleAccount?.id_token)}
          googleEnabled={googleEnabled}
        />
      </div>

      <div className="mt-8">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Profile</h2>
        <ProfileForm
          currentName={person.name}
          currentEmail={person.email ?? ""}
          requirePassword={Boolean(person.passwordHash)}
        />
      </div>

      <div className="mt-8">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Payment handles</h2>
        <PaymentHandlesForm
          currentVenmoHandle={person.venmoHandle ?? ""}
          currentPaypalHandle={person.paypalHandle ?? ""}
        />
      </div>

      <div className="mt-8">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Claude connector</h2>
        <ClaudeConnector personId={person.id} />
      </div>

      {!googleAccount && (
        <div className="mt-8">
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Password</h2>
          <PasswordForm />
        </div>
      )}
    </div>
  );
}
