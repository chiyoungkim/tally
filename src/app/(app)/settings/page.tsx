import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { HomeCurrencyForm } from "./home-currency-form";
import { ExchangeRatesTable } from "./exchange-rates-table";
import { InviteCodeForm } from "./invite-code-form";

export default async function SettingsPage() {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/");

  const [settings, rates] = await Promise.all([
    prisma.settings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } }),
    prisma.exchangeRate.findMany({ orderBy: { currency: "asc" } }),
  ]);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold">Settings</h1>

      <div className="mt-6">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Home currency</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Balances across groups and currencies are converted to this currency for display.
        </p>
        <HomeCurrencyForm currentCurrency={settings.homeCurrency} />
      </div>

      <div className="mt-8">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Exchange rates</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Manual conversion rates used for expenses in other currencies. 1 unit of the currency equals this many{" "}
          {settings.homeCurrency}. Currencies with no rate here fall back to a 1:1 conversion.
        </p>
        <ExchangeRatesTable
          rates={rates.map((r) => ({ currency: r.currency, rateToHome: r.rateToHome.toString() }))}
          homeCurrency={settings.homeCurrency}
        />
      </div>

      <div className="mt-8">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Invitation code</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Anyone with this code can create their own account at /register. Clear it to close registration.
        </p>
        <InviteCodeForm currentCode={settings.inviteCode} />
      </div>
    </div>
  );
}
