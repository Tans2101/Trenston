import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import ItemCard from "@/components/ItemCard";
import PlacePicker from "@/components/PlacePicker";
import { Dialog, Empty, Loading, Page, Problem, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { count } from "@/lib/format";
import { usePlace } from "@/lib/place";
import { useSession } from "@/lib/session";
import { remember, remembered, useLoad } from "@/lib/useLoad";
import { Hero, Needs, Story } from "@/pages/HomeSections";

const NONE = { items: [], more: null };

export default function Browse() {
  const [params, setParams] = useSearchParams();
  const { status, me } = useSession();
  const { place, radius, setPlace, setRadius, query: at } = usePlace();
  const q = params.get("q") || "";
  const category = params.get("category") || "";
  const looking = q || category;
  const [typed, setTyped] = useState(q);
  const [extra, setExtra] = useState(NONE);
  const [moving, setMoving] = useState(false);
  const [alerted, setAlerted] = useState(false);
  const { data: options } = useLoad("/options");
  const { data: totals } = useLoad("/totals");
  const query = new URLSearchParams({ ...(q && { q }), ...(category && { category }), ...at, ...(place && { radius }) }).toString();
  const { data, error, reload } = useLoad(`/listings?${query}`);
  const near = place || me?.place;      // alerts need an area, even when looking everywhere
  const act = useAction();
  const alert = useAction();

  useEffect(() => { setExtra(remembered(`more?${query}`) || NONE); setAlerted(false); alert.clear(); }, [query]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTyped(q); }, [q]);

  const change = (next) => setParams(Object.fromEntries(Object.entries({ q, category, ...next }).filter(([, v]) => v)));
  const items = [...new Map([...(data?.items || []), ...extra.items].map((i) => [i.id, i])).values()];
  const more = extra.more ?? data?.more;
  const loadMore = () => act.run(async () => {
    const page = await api(`/listings?${query}&before=${encodeURIComponent(items[items.length - 1].created_at)}`);
    setExtra((x) => { const next = { items: [...x.items, ...page.items], more: page.more }; remember(`more?${query}`, next); return next; });
  });
  const addAlert = () => alert.run(async () => { await api("/alerts", { method: "POST", json: { words: q, category, radius, place: near } }); setAlerted(true); });

  return (
    <>
      {status === "out" && !looking && <Hero />}
      <div id="items" className="scroll-mt-20" />
      <Page>
        {!looking && <Needs query={new URLSearchParams({ ...at, ...(place && { radius }) }).toString()} />}
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          {status === "out" && !looking ? <h2 className="display text-3xl md:text-4xl">Being given away</h2> : <h1 className="display text-3xl md:text-4xl">Being given away</h1>}
          <button type="button" className="link min-h-[44px] text-left font-medium" onClick={() => setMoving(true)}>
            {place ? `${place.name.split(",")[0]}, within ${radius} km` : "Everywhere"}
          </button>
        </div>
          <form className="mt-6 flex max-w-2xl gap-2" role="search" onSubmit={(e) => { e.preventDefault(); change({ q: typed.trim() }); }}>
            <label className="sr-only" htmlFor="q">Search items</label>
            <input id="q" type="search" className="input" placeholder="A desk, a guitar, a good book" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={80} />
            <button className="btn" type="submit">Search</button>
          </form>
          <div role="group" aria-label="Categories" className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
            {["", ...(options?.categories || [])].map((c) => (
              <button key={c} type="button" aria-pressed={c === category} onClick={() => change({ category: c })}
                className={`min-h-[44px] shrink-0 rounded-[10px] border px-4 text-[0.9375rem] font-medium ${c === category ? "border-navy bg-navy text-white" : "border-line hover:border-ink"}`}>{c || "Everything"}</button>
            ))}
          </div>
        {looking && status === "in" && me.ready && near && (
          <div className="mt-3">
            {alerted ? <p role="status" className="py-2 font-medium text-navy">Done. It'll be in your inbox when one turns up.</p>
              : <button type="button" className="link py-2 font-medium" disabled={alert.busy} onClick={addAlert}>Tell me when one turns up near {near.name.split(",")[0]}</button>}
            <Problem error={alert.error} />
          </div>
        )}
        <div className="mt-7">
          {error && <Problem error={error} retry={reload} />}
          {!data && !error && <Loading />}
          {data && !items.length && (
            <Empty title={looking ? "No luck this time" : "Nothing here yet. Be the first to give."}>
              <p>{looking ? "Try another word, look further out, or tell people what you need." : "Something you haven't touched in a year could be just what someone needs."}</p>
              <div className="mt-5 flex flex-wrap gap-3">
                {looking ? <Link to={`/wanted?new=${encodeURIComponent(q)}`} className="btn">Ask for one</Link> : <Link to="/give" className="btn">Give something</Link>}
                {looking && <button type="button" className="btn btn-line" onClick={() => setParams({})}>Clear search</button>}
                {place && <button type="button" className="btn btn-line" onClick={() => setMoving(true)}>Change area</button>}
              </div>
            </Empty>
          )}
          <div className="grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 xl:grid-cols-5">
            {items.map((i) => <ItemCard key={i.id} item={i} />)}
          </div>
          {more && <button type="button" className="btn btn-line mt-10" disabled={act.busy} onClick={loadMore}>{act.busy ? "Loading" : "Show more"}</button>}
          <div className="mt-4"><Problem error={act.error} /></div>
        </div>
        {totals?.collected >= 10 && <p className="mt-12 border-t border-line pt-6 text-lg">{count(totals.collected, "thing has", "things have")} been passed on so far, by {count(totals.givers, "person", "people")}.</p>}
      </Page>
      {status === "out" && !looking && <Story />}
      <Dialog open={moving} onClose={() => setMoving(false)} title="Where to look">
        <PlacePicker value={place} onChange={setPlace} label="Around" />
        {place && (
          <div className="mt-4">
            <label className="label" htmlFor="radius">How far?</label>
            <select id="radius" className="input" value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
              {(options?.radii || [radius]).map((r) => <option key={r} value={r}>Within {r} km</option>)}
            </select>
          </div>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" className="btn" onClick={() => setMoving(false)}>Done</button>
          {place && <button type="button" className="btn btn-line" onClick={() => { setPlace(null); setMoving(false); }}>Show everywhere</button>}
        </div>
      </Dialog>
    </>
  );
}
