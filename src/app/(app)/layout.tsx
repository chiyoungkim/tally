import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { OfflineSync } from "@/components/offline-sync";
import { Nav } from "./nav";
import { SignOutButton } from "./sign-out-button";
import { Plus, Settings } from "lucide-react";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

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
          <Button
            render={<Link href="/add" />}
            nativeButton={false}
            size="sm"
            className="hidden sm:inline-flex"
          >
            <Plus className="size-4" />
            Add
          </Button>
          <span className="hidden sm:inline text-sm text-muted-foreground">
            {session.user.name}
          </span>
          {session.user.role === "ADMIN" && (
            <Button render={<Link href="/settings" />} nativeButton={false} variant="ghost" size="icon-sm">
              <Settings className="size-4" />
            </Button>
          )}
          <SignOutButton />
        </div>
      </header>
      <main className="flex-1 px-4 py-6 pb-20 sm:pb-6">{children}</main>
      <Toaster />
      <OfflineSync />
    </div>
  );
}
