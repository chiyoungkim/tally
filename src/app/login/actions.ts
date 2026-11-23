"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import { safeNext } from "@/lib/safe-next";

export async function loginAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  try {
    await signIn("credentials", {
      email: formData.get("email"),
      password: formData.get("password"),
      redirectTo: safeNext(formData.get("next")),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return "Invalid email or password.";
    }
    throw error;
  }
}

export async function googleSignInAction(formData: FormData) {
  // Redirects to Google; the signIn callback in src/auth.ts decides who may come back in.
  await signIn("google", { redirectTo: safeNext(formData.get("next")) });
}
