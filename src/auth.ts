import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { googleEnabled } from "@/lib/google-config";
import { handleGoogleCallback } from "@/lib/google-auth";
import { LINK_COOKIE } from "@/lib/link-state";
import { refreshToken, type SnapshotCache } from "@/lib/token-refresh";

const snapshotCache: SnapshotCache = new Map();

/** Id of the person whose session cookie is on the current request (route-handler context). */
async function currentSessionUserId(): Promise<string | null> {
  const session = await nextAuth.auth();
  return session?.user?.id ?? null;
}

const nextAuth = NextAuth({
  session: { strategy: "jwt" },
  // Auth.js error redirects (OAuth failures, misconfiguration) land on the login page too.
  pages: { signIn: "/login", error: "/login" },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: async (credentials) => {
        const email = credentials?.email;
        const password = credentials?.password;
        if (typeof email !== "string" || typeof password !== "string") return null;

        const person = await prisma.person.findUnique({ where: { email } });
        if (!person || !person.passwordHash) return null;

        const valid = await bcrypt.compare(password, person.passwordHash);
        if (!valid) return null;

        return {
          id: person.id,
          name: person.name,
          email: person.email,
          role: person.role,
        };
      },
    }),
    // Reads AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET. No adapter is configured on purpose: Google
    // sign-in must never create people, only attach to existing ones (see signIn callback).
    ...(googleEnabled
      ? [
          Google({
            authorization: { params: { scope: "openid email profile", prompt: "select_account" } },
          }),
        ]
      : []),
  ],
  callbacks: {
    signIn: async ({ user, account, profile }) => {
      if (account?.provider !== "google") return true; // Credentials already verified in authorize()
      if (!account.providerAccountId) return "/login?error=google_failed";

      const cookieStore = await cookies();
      const linkCookie = cookieStore.get(LINK_COOKIE)?.value ?? null;
      if (linkCookie) cookieStore.delete(LINK_COOKIE); // single use, whatever the outcome

      return handleGoogleCallback({
        db: prisma,
        user,
        google: {
          providerAccountId: account.providerAccountId,
          email: profile?.email,
          emailVerified: profile?.email_verified === true,
          picture: typeof profile?.picture === "string" ? profile.picture : null,
          idToken: account.id_token ?? null,
        },
        linkCookie,
        sessionUserId: linkCookie ? await currentSessionUserId() : null,
        secret: process.env.AUTH_SECRET,
      });
    },
    jwt: async ({ token, user }) => {
      if (user) {
        // Fresh sign-in (Credentials, or Google after the signIn callback adopted the Person).
        token.id = user.id;
        token.role = user.role;
        token.checkedAt = Date.now();
        return token;
      }
      // Existing session: pick up role/name changes and archiving within a few minutes.
      return refreshToken(token, {
        now: Date.now(),
        cache: snapshotCache,
        fetchPerson: (id) =>
          prisma.person.findUnique({
            where: { id },
            select: { id: true, name: true, email: true, role: true, archivedAt: true, isGhost: true },
          }),
      });
    },
    session: ({ session, token }) => {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as "ADMIN" | "MEMBER";
      }
      return session;
    },
  },
});

export const { handlers, auth, signIn, signOut } = nextAuth;
