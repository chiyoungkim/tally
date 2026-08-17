import Decimal from "decimal.js";

export function formatMoney(amount: Decimal | number | string, currency = "USD"): string {
  const value = amount instanceof Decimal ? amount.toNumber() : Number(amount);
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value);
}
