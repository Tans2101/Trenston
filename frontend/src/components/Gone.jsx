import { useState } from "react";
import { Problem, useAction } from "@/components/ui";
import { api } from "@/lib/api";

/** Ask the giver who has the item now, then take it off the board. */
export default function Gone({ item, onDone }) {
  const asked = item.requests.filter((r) => ["pending", "accepted"].includes(r.status));
  const [who, setWho] = useState(asked.find((r) => r.status === "accepted")?.id || (asked.length ? "" : "other"));
  const act = useAction();
  return (
    <form onSubmit={(e) => { e.preventDefault(); act.run(async () => { await api(`/listings/${item.id}/gone`, { method: "POST", json: { request_id: who === "other" ? null : who } }); await onDone(); }); }}>
      {asked.length ? (
        <fieldset><legend className="text-gray">Who has it now?</legend>
          <div className="mt-2 divide-y divide-line border-y border-line">
            {[...asked.map((r) => [r.id, r.person.name]), ["other", "Someone else"]].map(([v, name]) => (
              <label key={v} className="flex min-h-[48px] items-center gap-3"><input type="radio" name="who" className="h-5 w-5 accent-navy" value={v} checked={who === v} onChange={() => setWho(v)} required />{name}</label>
            ))}
          </div>
        </fieldset>
      ) : <p className="text-gray">It comes off the board. This can't be undone.</p>}
      {!!asked.length && <p className="mt-4 text-sm text-gray">It comes off the board and anyone else who asked is told. This can't be undone.</p>}
      <div className="mt-4"><Problem error={act.error} /></div>
      <button type="submit" className="btn mt-4" disabled={act.busy}>It's gone</button>
    </form>
  );
}
