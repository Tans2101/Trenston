import { useEffect, useId, useState } from "react";
import { Problem, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { locate } from "@/lib/place";

export default function PlacePicker({ value, onChange, label = "Where are you?" }) {
  const id = useId();
  const [text, setText] = useState("");
  const [found, setFound] = useState(null);
  const act = useAction();

  useEffect(() => {
    if (text.trim().length < 2) { setFound(null); return undefined; }
    const stop = new AbortController();
    const timer = setTimeout(() => {
      api(`/places?q=${encodeURIComponent(text)}`, { signal: stop.signal }).then(setFound).catch(() => {});
    }, 200);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [text]);

  const choose = (p) => { setText(""); setFound(null); onChange(p); };
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {value && <p className="mb-2 font-semibold">{value.name}</p>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <input id={id} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={value ? "Search to change" : "Search for your city"} autoComplete="off" maxLength={60} />
        <button type="button" className="btn btn-line shrink-0" disabled={act.busy} onClick={() => act.run(async () => choose(await locate()))}>{act.busy ? "Finding you" : "Use my location"}</button>
      </div>
      {found && (
        <ul className="mt-2 border border-line" aria-label="Matching cities">
          {found.map((p) => <li key={`${p.lat},${p.lng}`} className="border-b border-line last:border-0"><button type="button" className="min-h-[44px] w-full px-3.5 py-2 text-left hover:bg-navy-soft" onClick={() => choose(p)}>{p.name}</button></li>)}
          {!found.length && <li className="px-3.5 py-3 text-gray">No match. Try the nearest bigger city.</li>}
        </ul>
      )}
      <div className="mt-2"><Problem error={act.error} /></div>
    </div>
  );
}
