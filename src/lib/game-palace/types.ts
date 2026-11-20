export type GpTripPerson = {
  gpUserId: string | null;
  name: string;
  email: string | null;
  rsvp?: "yes" | "maybe";
};

export type GpTrip = {
  kind: "stay" | "event";
  id: string;
  title: string;
  start: string;
  /** Trip start date (YYYY-MM-DD) in the house timezone, when Game Palace provides it. */
  localDate?: string;
  end: string;
  place: string;
  people: GpTripPerson[];
  gpUrl?: string;
};

export type GpPerson = { gpUserId: string; name: string; email: string | null; disabled: boolean };
