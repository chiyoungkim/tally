"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Users, UsersRound, Plus, Home, Repeat, Tag } from "lucide-react";

const links = [
  { href: "/", label: "Dashboard", icon: Home },
  { href: "/people", label: "People", icon: Users },
  { href: "/groups", label: "Groups", icon: UsersRound },
  { href: "/occasions", label: "Occasions", icon: Tag },
  { href: "/recurring", label: "Recurring", icon: Repeat },
];

export function Nav() {
  const pathname = usePathname();

  return (
    <>
      <nav className="hidden sm:flex items-center gap-1">
        {links.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>

      {/* mobile bottom nav */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-40 flex items-stretch border-t bg-background">
        {links.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-medium",
                active ? "text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className="size-5" />
              {label}
            </Link>
          );
        })}
        <Link
          href="/add"
          className="flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-medium text-muted-foreground"
        >
          <Plus className="size-5" />
          Add
        </Link>
      </nav>
    </>
  );
}
