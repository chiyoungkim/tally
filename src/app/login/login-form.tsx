"use client";

import { useActionState } from "react";
import Link from "next/link";
import { GOOGLE_LOGIN_HINT } from "@/lib/auth-errors";
import { googleSignInAction, loginAction } from "./actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function LoginForm({
  googleEnabled,
  initialError,
  next = "/",
}: {
  googleEnabled: boolean;
  initialError: string | null;
  next?: string;
}) {
  const [error, formAction, pending] = useActionState(loginAction, undefined);

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Tally</CardTitle>
        </CardHeader>
        <CardContent>
          {initialError && (
            <p
              role="alert"
              className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {initialError}
            </p>
          )}
          {googleEnabled && (
            <>
              <form action={googleSignInAction}>
                <input type="hidden" name="next" value={next} />
                <Button type="submit" variant="outline" size="lg" className="w-full gap-2">
                  <GoogleMark />
                  Continue with Google
                </Button>
              </form>
              <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                or sign in with a password
                <span className="h-px flex-1 bg-border" />
              </div>
            </>
          )}
          <form action={formAction} className="flex flex-col gap-4">
            <input type="hidden" name="next" value={next} />
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" required autoFocus />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Password</Label>
              <Input id="password" name="password" type="password" required />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={pending} className="mt-2">
              {pending ? "Signing in..." : "Sign in"}
            </Button>
          </form>
          {googleEnabled && (
            <p className="mt-3 text-center text-xs text-muted-foreground">{GOOGLE_LOGIN_HINT}</p>
          )}
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Have an invitation code?{" "}
            <Link href="/register" className="underline">
              Create an account
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.81z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.92l-3.88-3a7.2 7.2 0 0 1-10.7-3.78H1.4v3.09A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.36 14.3a7.2 7.2 0 0 1 0-4.6V6.61H1.4a12 12 0 0 0 0 10.78l3.96-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.6 4.58 1.8l3.44-3.44A12 12 0 0 0 1.4 6.6l3.96 3.1A7.2 7.2 0 0 1 12 4.75z" />
    </svg>
  );
}
