import { Utensils, Home, Plane, Zap, ShoppingCart, Car, PartyPopper, Receipt, type LucideIcon } from "lucide-react";
import type { Category } from "@prisma/client";

export const CATEGORY_ICONS: Record<Category, LucideIcon> = {
  FOOD: Utensils,
  RENT: Home,
  TRAVEL: Plane,
  UTILITIES: Zap,
  GROCERIES: ShoppingCart,
  TRANSPORT: Car,
  FUN: PartyPopper,
  OTHER: Receipt,
};

export const CATEGORY_LABELS: Record<Category, string> = {
  FOOD: "Food",
  RENT: "Rent",
  TRAVEL: "Travel",
  UTILITIES: "Utilities",
  GROCERIES: "Groceries",
  TRANSPORT: "Transport",
  FUN: "Fun",
  OTHER: "Other",
};

// Text/background pairs chosen for contrast in both light and dark mode.
export const CATEGORY_COLORS: Record<Category, string> = {
  FOOD: "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-100",
  RENT: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100",
  TRAVEL: "bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-100",
  UTILITIES: "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-100",
  GROCERIES: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100",
  TRANSPORT: "bg-cyan-100 text-cyan-800 dark:bg-cyan-900 dark:text-cyan-100",
  FUN: "bg-pink-100 text-pink-800 dark:bg-pink-900 dark:text-pink-100",
  OTHER: "bg-slate-100 text-slate-800 dark:bg-slate-900 dark:text-slate-100",
};

export const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[];
