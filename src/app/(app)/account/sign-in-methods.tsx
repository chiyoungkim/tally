import { CheckCircle2, Circle } from "lucide-react";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { startGoogleLinkAction } from "./google-actions";
import { UnlinkGoogleForm } from "./unlink-google-form";

export function SignInMethods({
  hasPassword,
  googleLinked,
  googleEmail,
  googleEnabled,
}: {
  hasPassword: boolean;
  googleLinked: boolean;
  googleEmail: string | null;
  googleEnabled: boolean;
}) {
  return (
    <div className="divide-y rounded-lg border" data-testid="sign-in-methods">
      <Row
        on={hasPassword && !googleLinked}
        title="Password"
        detail={googleLinked ? "Replaced by Google" : hasPassword ? "Set" : "Not set"}
      />
      <Row
        on={googleLinked}
        title="Google"
        detail={
          googleLinked
            ? googleEmail
              ? `Linked: ${googleEmail}`
              : "Linked"
            : googleEnabled
              ? "Not linked"
              : "Not available (Google sign-in is not configured)"
        }
        note={
          !googleLinked && googleEnabled
            ? "Linking Google retires your password: you will sign in with Google only. You can switch back later by unlinking and choosing a new password."
            : undefined
        }
        action={
          !googleLinked && googleEnabled ? (
            <form action={startGoogleLinkAction}>
              <ConfirmSubmitButton
                size="sm"
                confirmMessage="Linking Google will remove your password. After this you sign in with Google only. Continue?"
              >
                Link Google account
              </ConfirmSubmitButton>
            </form>
          ) : null
        }
      />
      {googleLinked && <UnlinkGoogleForm />}
    </div>
  );
}

function Row({
  on,
  title,
  detail,
  note,
  action,
}: {
  on: boolean;
  title: string;
  detail: string;
  note?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="flex min-w-0 items-center gap-3">
        {on ? (
          <CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-label="On" />
        ) : (
          <Circle className="size-5 shrink-0 text-muted-foreground" aria-label="Off" />
        )}
        <div className="min-w-0">
          <div className="text-sm font-medium">{title}</div>
          <div className="break-words text-sm text-muted-foreground">{detail}</div>
          {note && <div className="mt-1 text-xs text-muted-foreground">{note}</div>}
        </div>
      </div>
      {action}
    </div>
  );
}
