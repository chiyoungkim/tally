import { googleEnabled } from "@/lib/google-config";
import { describeAuthError } from "@/lib/auth-errors";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  const code = Array.isArray(error) ? error[0] : error;
  return <LoginForm googleEnabled={googleEnabled} initialError={describeAuthError(code)} />;
}
