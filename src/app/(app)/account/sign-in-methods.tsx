import { CheckCircle2, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { startGoogleLinkAction, unlinkGoogleAction } from "./google-actions";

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
        on={hasPassword}
        title="Password"
        detail={hasPassword ? "Set. Always available as a way in." : "Not set"}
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
        action={
          googleLinked ? (
            hasPassword ? (
              <form action={unlinkGoogleAction}>
                <Button type="submit" variant="outline" size="sm">
                  Unlink Google
                </Button>
              </form>
            ) : (
              <span className="text-xs text-muted-foreground">Set a password to unlink</span>
            )
          ) : googleEnabled ? (
            <form action={startGoogleLinkAction}>
              <Button type="submit" size="sm">
                Link Google account
              </Button>
            </form>
          ) : null
        }
      />
    </div>
  );
}

function Row({
  on,
  title,
  detail,
  action,
}: {
  on: boolean;
  title: string;
  detail: string;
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
        </div>
      </div>
      {action}
    </div>
  );
}
