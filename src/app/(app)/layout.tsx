import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { OfflineSync } from "@/components/offline-sync";
import { prisma } from "@/lib/prisma";
import { googleEnabled } from "@/lib/google-config";
import { getGpConfig } from "@/lib/game-palace/config";
import { GoogleLinkBanner } from "./google-link-banner";
import { Nav } from "./nav";
import { UserMenu } from "./user-menu";
import { ArrowLeftRight, Plus } from "lucide-react";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  // Nudge password-only people to link Google (only when Google sign-in is configured).
  let showGoogleBanner = false;
  if (googleEnabled) {
    const [person, googleAccount] = await Promise.all([
      prisma.person.findUnique({ where: { id: session.user.id }, select: { passwordHash: true } }),
      prisma.account.findFirst({ where: { userId: session.user.id, provider: "google" }, select: { id: true } }),
    ]);
    showGoogleBanner = Boolean(person?.passwordHash) && !googleAccount;
  }

  const gpHome = getGpConfig()?.baseUrl ?? null;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b bg-background px-4 py-3">
        <div className="flex items-center gap-6">
          <Link href="/" className="text-lg font-semibold">
            Tally
          </Link>
          <Nav />
        </div>
        <div className="flex items-center gap-2">
          {gpHome && (
            <a
              href={gpHome}
              data-testid="app-switcher"
              className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground sm:text-sm"
            >
              <ArrowLeftRight className="size-3.5" />
              <span className="sm:hidden">Game Palace</span>
              <span className="hidden sm:inline">Tally &#8644; Game Palace</span>
            </a>
          )}
          <Button
            render={<Link href="/add" />}
            nativeButton={false}
            size="sm"
            className="hidden sm:inline-flex"
          >
            <Plus className="size-4" />
            Add
          </Button>
          <UserMenu
            id={session.user.id}
            name={session.user.name ?? "You"}
            email={session.user.email ?? ""}
            isAdmin={session.user.role === "ADMIN"}
          />
        </div>
      </header>
      <GoogleLinkBanner eligible={showGoogleBanner} />
      <main className="flex-1 px-4 py-6 pb-20 sm:pb-6">{children}</main>
      <Toaster />
      <OfflineSync />
    </div>
  );
}
