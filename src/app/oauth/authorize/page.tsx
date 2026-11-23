import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { activePerson, checkAuthorizeRequest } from "@/lib/mcp/oauth";
import { decideAuthorization } from "./actions";

export const metadata = { title: "Connect Claude · Tally" };
export const dynamic = "force-dynamic";

const KEYS = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state", "resource"] as const;

function Shell({ children, testid, title }: { children: React.ReactNode; testid: string; title: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md" data-testid={testid}>
        <CardHeader>
          <CardTitle className="text-xl" data-testid="consent-title">{title}</CardTitle>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </main>
  );
}

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const params: Record<string, string> = {};
  for (const k of KEYS) {
    const v = sp[k];
    if (typeof v === "string") params[k] = v;
  }
  const session = await auth();
  if (!session?.user?.id) redirect(`/login?next=${encodeURIComponent(`/oauth/authorize?${new URLSearchParams(params).toString()}`)}`);

  const check = await checkAuthorizeRequest(params);
  if (!check.ok) {
    return (
      <Shell testid="oauth-error" title="We can't connect this app">
        <p className="text-sm text-muted-foreground">{check.description}</p>
        <p className="mt-4 text-sm"><Link className="underline" href="/">Back to Tally</Link></p>
      </Shell>
    );
  }
  const me = await activePerson(session.user.id);
  if (!me) {
    return (
      <Shell testid="oauth-refused" title="This account can't connect Claude">
        <p className="text-sm text-muted-foreground">Only active Tally accounts can connect. Nothing was shared with {check.client.clientName}.</p>
        <p className="mt-4 text-sm"><Link className="underline" href="/">Back to Tally</Link></p>
      </Shell>
    );
  }
  let host = "";
  try { host = new URL(check.redirectUri).host; } catch { host = ""; }
  return (
    <Shell testid="oauth-consent" title={`Allow ${check.client.clientName} to read and add to Tally as ${me.name}?`}>
      <div className="grid gap-4 text-sm">
        <div>
          <p className="font-semibold">It can</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
            <li>Read your balances, people, groups, expenses, occasions, spending summaries, settlements and recurring expenses (only what you can see in Tally)</li>
            <li>Add expenses and record payments between you and someone else, when you ask it to</li>
          </ul>
        </div>
        <div>
          <p className="font-semibold">It can&apos;t</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
            <li>Edit or delete expenses or payments</li>
            <li>Create or change groups, people, recurring expenses or settings</li>
            <li>See groups you are not in, or act as anyone but you</li>
          </ul>
        </div>
        <p className="text-xs text-muted-foreground">
          You can disconnect any time in Account → Claude connector. {host && <>After you choose, you&apos;ll be sent back to <b>{host}</b>.</>}
        </p>
      </div>
      <form action={decideAuthorization} className="mt-5 flex gap-2">
        {KEYS.map((k) => params[k] != null && <input key={k} type="hidden" name={k} value={params[k]} />)}
        <Button type="submit" name="decision" value="deny" variant="outline" className="flex-1" data-testid="consent-deny">Cancel</Button>
        <Button type="submit" name="decision" value="allow" className="flex-1" data-testid="consent-allow">Allow</Button>
      </form>
    </Shell>
  );
}
