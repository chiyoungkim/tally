import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { getGpConfig } from "./config";
import { verifyRequest, type ReplayCache } from "./sign";
import { provisionPerson, type AuditFn } from "./provision";

export type EndpointResponse = { status: number; body: unknown };

const bodySchema = z.object({
  gpUserId: z.string().trim().min(1).max(200),
  name: z.string().trim().min(1).max(100),
  email: z.email().max(320).nullable().optional(),
});

/**
 * Pure request handler for POST /api/integrations/game-palace/people (the route file only adapts
 * Next's Request to this). Order matters: not configured -> 404; bad/stale/replayed signature ->
 * 401 with no detail; only then is the body looked at.
 */
export async function handleProvisionRequest(opts: {
  db: Pick<PrismaClient, "person">;
  audit: AuditFn;
  method: string;
  pathWithQuery: string;
  rawBody: string;
  signatureHeader: string | null;
  now?: number;
  replayCache?: ReplayCache;
}): Promise<EndpointResponse> {
  const cfg = getGpConfig();
  if (!cfg) return { status: 404, body: { error: "not_found" } };

  const verified = verifyRequest({
    secret: cfg.secret,
    header: opts.signatureHeader,
    method: opts.method,
    pathWithQuery: opts.pathWithQuery,
    rawBody: opts.rawBody,
    now: opts.now,
    replayCache: opts.replayCache,
  });
  if (!verified) return { status: 401, body: {} };

  let json: unknown;
  try {
    json = JSON.parse(opts.rawBody);
  } catch {
    return { status: 400, body: { error: "invalid_body" } };
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return { status: 400, body: { error: "invalid_body" } };

  const result = await provisionPerson(
    opts.db,
    { gpUserId: parsed.data.gpUserId, name: parsed.data.name, email: parsed.data.email ?? null },
    opts.audit,
  );
  if (!result.ok) return { status: 409, body: { error: result.error } };
  return {
    status: 200,
    body: { status: result.status, tallyPersonId: result.person.id, isGhost: result.person.isGhost },
  };
}
