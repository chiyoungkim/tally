import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit";
import { handleProvisionRequest } from "@/lib/game-palace/endpoint";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const { status, body } = await handleProvisionRequest({
    db: prisma,
    // The provisioned person is the audit actor: there is no signed-in Tally user on this call.
    audit: (personId, action, changes) => recordAudit("PERSON", personId, action, personId, changes),
    method: req.method,
    pathWithQuery: req.nextUrl.pathname + req.nextUrl.search,
    rawBody,
    signatureHeader: req.headers.get("x-gp-signature"),
  });
  return NextResponse.json(body, { status });
}
