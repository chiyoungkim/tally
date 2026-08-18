"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { User, Settings, LogOut, Sun, Moon, Monitor } from "lucide-react";
import { PersonAvatar } from "@/components/person-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOutAction } from "./actions";

const THEME_CYCLE = ["light", "dark", "system"] as const;
type ThemeOption = (typeof THEME_CYCLE)[number];
const THEME_ICONS: Record<ThemeOption, typeof Sun> = { light: Sun, dark: Moon, system: Monitor };
const THEME_LABELS: Record<ThemeOption, string> = { light: "Light", dark: "Dark", system: "System" };

// True only once the client has hydrated -- next-themes doesn't know the real
// theme until then, so we render a stable default (system) until this flips.
function useMounted(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

export function UserMenu({
  id,
  name,
  email,
  isAdmin,
}: {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
}) {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();

  const current: ThemeOption = mounted && THEME_CYCLE.includes(theme as ThemeOption) ? (theme as ThemeOption) : "system";
  const ThemeIcon = THEME_ICONS[current];

  function cycleTheme() {
    const idx = THEME_CYCLE.indexOf(current);
    setTheme(THEME_CYCLE[(idx + 1) % THEME_CYCLE.length]);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <PersonAvatar id={id} name={name} size="sm" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <div className="flex flex-col gap-0.5 px-1.5 py-1">
          <span className="text-sm font-medium text-foreground">{name}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">{email}</span>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuLinkItem render={<Link href="/account" />} closeOnClick>
          <User className="size-4" />
          Account
        </DropdownMenuLinkItem>
        {isAdmin && (
          <DropdownMenuLinkItem render={<Link href="/settings" />} closeOnClick>
            <Settings className="size-4" />
            Settings
          </DropdownMenuLinkItem>
        )}
        <DropdownMenuItem closeOnClick={false} onClick={cycleTheme}>
          <ThemeIcon className="size-4" />
          Theme: {THEME_LABELS[current]}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => signOutAction()}>
          <LogOut className="size-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
