"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { GpPerson } from "@/lib/game-palace/types";
import { linkGpPersonAction, loadGpPeopleAction, unlinkGpPersonAction } from "./actions";

/** Admin: show / set / clear the Game Palace user linked to a Tally person (ghosts included). */
export function GamePalaceLinkSection({ personId, gpUserId }: { personId: string; gpUserId: string | null }) {
  const router = useRouter();
  const [linkedId, setLinkedId] = useState(gpUserId);
  const [gpPeople, setGpPeople] = useState<GpPerson[] | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Load GP's people once (linked name lookup + picker).
  useEffect(() => {
    let cancelled = false;
    loadGpPeopleAction().then((r) => {
      if (cancelled) return;
      if (r.ok) setGpPeople(r.people);
      else setLoadError(r.message);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const linked = linkedId ? gpPeople?.find((p) => p.gpUserId === linkedId) : undefined;
  const q = query.trim().toLowerCase();
  const matches = (gpPeople ?? [])
    .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.email ?? "").toLowerCase().includes(q))
    .slice(0, 50);

  function link() {
    if (!selected) return;
    setError(null);
    startTransition(async () => {
      const r = await linkGpPersonAction(personId, selected);
      if (r.error) return setError(r.error);
      setLinkedId(selected);
      setSelected("");
      router.refresh();
    });
  }

  function unlink() {
    setError(null);
    startTransition(async () => {
      const r = await unlinkGpPersonAction(personId);
      if (r.error) return setError(r.error);
      setLinkedId(null);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border p-3" data-testid="gp-link-section">
      <Label>Game Palace link</Label>
      {linkedId ? (
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm">
            Linked to <span className="font-medium">{linked?.name ?? `Game Palace user ${linkedId}`}</span>
            {linked?.email && <span className="text-muted-foreground"> ({linked.email})</span>}
          </p>
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={unlink}>
            Unlink
          </Button>
        </div>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">Not linked. Pick the matching Game Palace person.</p>
          {loadError ? (
            <p className="text-xs text-destructive">{loadError}</p>
          ) : (
            <>
              <Input
                placeholder="Search Game Palace people..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search Game Palace people"
              />
              <div className="max-h-40 overflow-y-auto rounded-md border" role="listbox" aria-label="Game Palace people">
                {gpPeople === null && <p className="p-2 text-xs text-muted-foreground">Loading...</p>}
                {matches.map((p) => (
                  <button
                    key={p.gpUserId}
                    type="button"
                    role="option"
                    aria-selected={selected === p.gpUserId}
                    onClick={() => setSelected(p.gpUserId)}
                    className={`flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-sm hover:bg-muted ${
                      selected === p.gpUserId ? "bg-muted font-medium" : ""
                    }`}
                  >
                    <span>
                      {p.name}
                      {p.email && <span className="text-muted-foreground"> · {p.email}</span>}
                    </span>
                    {p.disabled && <span className="text-xs text-muted-foreground">disabled</span>}
                  </button>
                ))}
                {gpPeople && matches.length === 0 && <p className="p-2 text-xs text-muted-foreground">No matches.</p>}
              </div>
              <Button type="button" size="sm" className="self-start" disabled={pending || !selected} onClick={link}>
                Link
              </Button>
            </>
          )}
        </>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
