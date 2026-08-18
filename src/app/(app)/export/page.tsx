import { requireUser } from "@/lib/session";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { format, startOfMonth } from "date-fns";

export default async function ExportPage() {
  await requireUser();

  const today = format(new Date(), "yyyy-MM-dd");
  const monthStart = format(startOfMonth(new Date()), "yyyy-MM-dd");

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold">Export</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Download posted expenses in a date range as a CSV file.
      </p>

      <form action="/api/export" method="GET" className="mt-6 flex flex-col gap-4">
        <div className="flex gap-4">
          <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor="from">From</Label>
            <Input id="from" name="from" type="date" defaultValue={monthStart} required />
          </div>
          <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor="to">To</Label>
            <Input id="to" name="to" type="date" defaultValue={today} required />
          </div>
        </div>
        <Button type="submit" className="self-start">
          Download CSV
        </Button>
      </form>
    </div>
  );
}
