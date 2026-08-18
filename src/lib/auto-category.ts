import type { Category } from "@prisma/client";

// Checked in order -- earlier, more-specific phrases win over later generic ones
// (e.g. "uber eats" must be tested before bare "uber").
const RULES: { keywords: string[]; category: Category }[] = [
  {
    category: "FOOD",
    keywords: [
      "uber eats", "ubereats", "doordash", "grubhub", "postmates", "seamless",
      "restaurant", "dinner", "lunch", "breakfast", "brunch", "cafe", "coffee",
      "starbucks", "chipotle", "mcdonald", "wendy", "chick-fil-a", "chickfila",
      "pizza", "sushi", "takeout", "take-out", "diner", "bakery", "deli",
    ],
  },
  {
    category: "GROCERIES",
    keywords: [
      "grocery", "groceries", "supermarket", "trader joe", "whole foods",
      "safeway", "kroger", "costco", "walmart", "aldi", "publix", "market",
    ],
  },
  {
    category: "TRAVEL",
    keywords: [
      "flight", "airline", "airfare", "airbnb", "hotel", "motel", "resort",
      "vacation", "expedia", "booking.com", "boarding pass", "trip to",
    ],
  },
  {
    category: "TRANSPORT",
    keywords: [
      "uber", "lyft", "taxi", "cab fare", "gas station", "gasoline", "fuel",
      "parking", "toll", "metro", "subway", "train ticket", "bus fare",
      "car rental", "rideshare",
    ],
  },
  {
    category: "UTILITIES",
    keywords: [
      "electric bill", "electricity", "water bill", "gas bill", "internet bill",
      "wifi", "comcast", "xfinity", "verizon", "at&t", "phone bill", "utility",
      "utilities", "trash bill", "sewer",
    ],
  },
  {
    category: "RENT",
    keywords: ["rent", "mortgage", "lease payment", "landlord"],
  },
  {
    category: "FUN",
    keywords: [
      "movie", "cinema", "concert", "netflix", "spotify", "hulu", "disney+",
      "bowling", "museum", "amusement park", "arcade", "bar tab", "cover charge",
      "game night", "tickets",
    ],
  },
];

/** Best-effort category guess from free text, purely keyword-based (no AI/API calls). */
export function guessCategory(description: string): Category | null {
  const needle = description.toLowerCase();
  for (const rule of RULES) {
    if (rule.keywords.some((kw) => needle.includes(kw))) {
      return rule.category;
    }
  }
  return null;
}
