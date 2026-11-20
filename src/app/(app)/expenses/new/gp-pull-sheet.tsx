"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CalendarDays, Loader2, MapPin, Users } from "lucide-react";
import type { GroupLite } from "@/lib/game-palace/prefill";
import type { TripResolution } from "@/lib/game-palace/resolve";
import { listGpTripsAction, resolveGpTripAction, type TripSummary } from "./gp-actions";
import { TripResolver, type TripApplied } from "./trip-resolver";

function fmtRange(start: string, end: string) {
  const f = (iso: string) => iso.slice(0, 10);
  return f(start) === f(end) ? f(start) : `${f(start)} to ${f(end)}`;
}

export function GpPullSheet({
  groups,
  people,
  currentUserId,
  homeCurrency,
  preferredGroupId,
  onApply,
}: {
  groups: GroupLite[];
  people: { id: string; name: string }[];
  currentUserId: string;
  homeCurrency: string;
  preferredGroupId?: string | null;
  onApply: (applied: TripApplied, source: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [trips, setTrips] = useState<TripSummary[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolution, setResolution] = useState<TripResolution | null>(null);

  async function openSheet() {
    setOpen(true);
    setResolution(null);
    setError(null);
    setLoading(true);
    const r = await listGpTripsAction();
    setLoading(false);
    if (r.ok) setTrips(r.trips);
    else {
      setTrips(null);
      setError(r.message);
    }
  }

  async function choose(t: TripSummary) {
    setError(null);
    setLoading(true);
    const r = await resolveGpTripAction(t.kind, t.id);
    setLoading(false);
    if (r.ok) setResolution(r.trip);
    else setError(r.message);
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={openSheet}>
        <MapPin className="size-4" />
        Pull from the Game Palace
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Pull from the Game Palace</SheetTitle>
            <SheetDescription>
              {resolution ? "Check who's who before filling in the expense." : "Pick a stay or event you were part of."}
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-3 p-4 pt-0">
            {loading && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading...
              </div>
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {!resolution && trips && trips.length === 0 && !loading && (
              <p className="text-sm text-muted-foreground">No recent stays or events found for you in the Game Palace.</p>
            )}
            {!resolution &&
              trips?.map((t) => (
                <button
                  key={`${t.kind}:${t.id}`}
                  type="button"
                  onClick={() => choose(t)}
                  className="flex flex-col gap-1 rounded-lg border p-3 text-left hover:bg-muted/50"
                >
                  <span className="font-medium">{t.title}</span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="size-3" /> {fmtRange(t.start, t.end)}
                    </span>
                    {t.place && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3" /> {t.place}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Users className="size-3" /> {t.peopleCount}
                    </span>
                  </span>
                </button>
              ))}
            {resolution && (
              <TripResolver
                trip={resolution}
                groups={groups}
                people={people}
                currentUserId={currentUserId}
                homeCurrency={homeCurrency}
                preferredGroupId={preferredGroupId}
                onApply={(applied) => {
                  setOpen(false);
                  setResolution(null);
                  onApply(applied, resolution.source);
                }}
              />
            )}
            {resolution && (
              <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setResolution(null)}>
                Back to trips
              </Button>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
