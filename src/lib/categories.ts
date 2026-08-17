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

export const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[];
