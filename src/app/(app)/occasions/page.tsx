import Link from "next/link";
import { format } from "date-fns";
import { getOccasionSummaries } from "@/lib/occasions";
import { getHomeCurrency } from "@/lib/balances";
import { formatMoney } from "@/lib/money";
import { requireUser } from "@/lib/session";
import { getViewerGroupIds } from "@/lib/group-access";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/empty-state";
import { Tag } from "lucide-react";

export default async function OccasionsPage() {
  const user = await requireUser();
  const viewerGroupIds = await getViewerGroupIds(user.id);
  const [summaries, homeCurrency] = await Promise.all([getOccasionSummaries(viewerGroupIds), getHomeCurrency()]);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold">Occasions</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Expenses tagged together across groups and direct tabs, e.g. everything from one trip.
      </p>

      <div className="mt-6 flex flex-col gap-2">
        {summaries.length === 0 && (
          <EmptyState
            icon={Tag}
            title="No occasions yet"
            description={
              'Tag an expense with one from the "Occasion" field on the full expense form, or bundle existing expenses together from an occasion\'s page.'
            }
          />
        )}
        {summaries.map((o) => (
          <Link key={o.name} href={`/occasions/${encodeURIComponent(o.name)}`}>
            <Card className="transition-colors hover:bg-muted/50">
              <CardContent className="flex items-center justify-between py-3">
                <div>
                  <div className="font-medium">{o.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {o.count} expense{o.count === 1 ? "" : "s"} ·{" "}
                    {o.earliestDate.getTime() === o.latestDate.getTime()
                      ? format(o.earliestDate, "MMM d, yyyy")
                      : `${format(o.earliestDate, "MMM d")} – ${format(o.latestDate, "MMM d, yyyy")}`}
                  </div>
                </div>
                <div className="text-sm font-medium">{formatMoney(o.totalSpent, homeCurrency)}</div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
