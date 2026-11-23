import { prisma } from "@/lib/prisma";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { resourceUrl, listConnections } from "@/lib/mcp/oauth";
import { CopyButton } from "./copy-button";
import { revokeConnectionAction } from "./connector-actions";

const fmt = (d: Date | null | undefined) =>
  d ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(d) + " UTC" : "never";

/** Account page card: how to connect Claude, who is connected (with Revoke), and the person's recent connector activity. */
export async function ClaudeConnector({ personId }: { personId: string }) {
  const [connections, activity, clients] = await Promise.all([
    listConnections(personId),
    prisma.mcpAuditLog.findMany({ where: { personId }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.oauthClient.findMany({ select: { clientId: true, clientName: true } }),
  ]);
  const clientName = new Map(clients.map((c) => [c.clientId, c.clientName]));
  const url = resourceUrl();

  return (
    <div className="rounded-lg border" data-testid="claude-connector">
      <div className="flex flex-col gap-3 p-4">
        <p className="text-sm text-muted-foreground">
          Let Claude read your balances and expenses and add expenses or payments for you, with exactly the access you have in Tally.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <code data-testid="connector-url" className="min-w-0 flex-1 select-all break-all rounded-md border bg-muted px-2 py-1.5 text-xs">{url}</code>
          <CopyButton value={url} />
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>In Claude, open Settings → Connectors → Add custom connector.</li>
          <li>Paste the URL above and name it Tally.</li>
          <li>Sign in to Tally if asked, then choose Allow.</li>
        </ol>
      </div>

      <div className="border-t p-4" data-testid="connected-apps">
        <h3 className="text-sm font-medium">Connected apps</h3>
        {connections.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nothing connected yet.</p>
        ) : (
          <ul className="mt-2 divide-y rounded-md border">
            {connections.map((c) => (
              <li key={c.familyId} className="flex items-center justify-between gap-3 p-3" data-testid="connection-row">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{c.clientName}</p>
                  <p className="text-xs text-muted-foreground">Connected {fmt(c.connectedAt)} · Last used {fmt(c.lastUsedAt)}</p>
                </div>
                <form action={revokeConnectionAction}>
                  <input type="hidden" name="familyId" value={c.familyId} />
                  <ConfirmSubmitButton size="sm" variant="outline" confirmMessage={`Disconnect ${c.clientName}? It will stop working immediately.`}>
                    Revoke
                  </ConfirmSubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t p-4" data-testid="mcp-activity">
        <h3 className="text-sm font-medium">Recent Claude activity</h3>
        {activity.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No activity yet.</p>
        ) : (
          <ul className="mt-2 divide-y rounded-md border text-sm">
            {activity.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 p-2.5">
                <span className="font-mono text-xs">
                  {a.tool}
                  {a.write && <span className="ml-1.5 rounded bg-amber-500/15 px-1 py-0.5 font-sans text-[10px] uppercase text-amber-700 dark:text-amber-400">change</span>}
                  {a.result !== "ok" && <span className="ml-1.5 rounded bg-destructive/10 px-1 py-0.5 font-sans text-[10px] uppercase text-destructive">{a.result === "rate_limited" ? "limited" : "error"}</span>}
                </span>
                <span className="text-xs text-muted-foreground">{clientName.get(a.clientId) ?? "App"} · {fmt(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

