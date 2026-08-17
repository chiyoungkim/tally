import { NextRequest, NextResponse } from "next/server";
import { runRecurringExpenseJob } from "@/lib/recurring";

export async function GET(request: NextRequest) {
  if (process.env.CRON_SECRET) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const result = await runRecurringExpenseJob();
  return NextResponse.json(result);
}
