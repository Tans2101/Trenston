export function ago(iso, now = Date.now()) {
  const mins = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "3 km away" once we know where the person is, otherwise the city. */
export const distance = (x) => (x.km ? (x.km <= 1 ? "Within 1 km" : `${x.km} km away`) : x.area.split(",")[0]);

export const pickupTime = (iso) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const monthYear = (iso) => new Date(iso).toLocaleDateString(undefined, { month: "short", year: "numeric" });

/** "Today", "Yesterday" or "Mon, 3 Jan", for the line between days in a chat. */
export function dayName(iso, now = new Date()) {
  const start = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(now) - start(new Date(iso))) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}
export const clock = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** The value a datetime-local field wants, in the person's own time zone. */
export function localInput(date) {
  const d = new Date(date);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

/** Only ever go back to a page on this site after signing in. */
export const safeNext = (path) => (/^\/(?![/\\])/.test(path || "") ? path : "/");

/** What a giver sees when choosing, so things can be shared fairly. */
export const history = (p) => [`Given ${p.given}`, `received ${p.received}`, p.missed && count(p.missed, "missed pickup"), p.since && `here since ${monthYear(p.since)}`].filter(Boolean).join(", ");

export const REQUEST_LABEL = {
  pending: "Asked", accepted: "Picked", declined: "Not this time", withdrawn: "Withdrawn",
  released: "Plans fell through", collected: "Collected", closed: "Closed",
};
export const ITEM_LABEL = { available: "Available", reserved: "Reserved", collected: "Gone", in_review: "Being checked", removed: "Removed" };
