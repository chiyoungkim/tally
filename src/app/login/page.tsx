import { googleEnabled } from "@/lib/google-config";
import { describeAuthError } from "@/lib/auth-errors";
import { safeNext } from "@/lib/safe-next";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; next?: string | string[] }>;
}) {
  const { error, next } = await searchParams;
  const nextPath = safeNext(Array.isArray(next) ? next[0] : next);
  const code = Array.isArray(error) ? error[0] : error;
  return <LoginForm googleEnabled={googleEnabled} initialError={describeAuthError(code)} next={nextPath} />;
}
