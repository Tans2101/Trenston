import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import ItemCard from "@/components/ItemCard";
import PlacePicker from "@/components/PlacePicker";
import Shelf from "@/components/Shelf";
import { Dialog, Empty, Loading, Page, Problem, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { count } from "@/lib/format";
import { usePlace } from "@/lib/place";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

function Intro() {
  return (
    <section className="on-navy bg-navy text-white">
      <div className="mx-auto grid max-w-6xl items-center gap-x-14 px-4 sm:px-6 md:grid-cols-[1.25fr_1fr]">
        <div className="py-10 sm:py-14">
          <h1 className="text-4xl leading-[1.06] sm:text-5xl">Everything here is free.</h1>
          <p className="mt-4 max-w-lg text-lg leading-relaxed text-[#D5DDEC]">People nearby list things they don't need any more. Find something you do, or give something away.</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link to="/give" className="btn btn-white">Give something</Link>
            <Link to="/help" className="link py-2 font-medium">How it works</Link>
          </div>
        </div>
        <Shelf className="hidden w-full py-8 md:block" />
      </div>
    </section>
  );
}

export default function Browse() {
  const [params, setParams] = useSearchParams();
  const { status, me } = useSession();
  const { place, radius, setPlace, setRadius, query: at } = usePlace();
  const q = params.get("q") || "";
  const category = params.get("category") || "";
  const [typed, setTyped] = useState(q);
  const [extra, setExtra] = useState({ items: [], more: null });
  const [moving, setMoving] = useState(false);
  const [alerted, setAlerted] = useState(false);
  const { data: options } = useLoad("/options");
  const { data: totals } = useLoad("/totals");
  const query = new URLSearchParams({ ...(q && { q }), ...(category && { category }), ...at, ...(place && { radius }) }).toString();
  const { data, error, reload } = useLoad(`/listings?${query}`);
  const act = useAction();
  const alert = useAction();

  useEffect(() => { setExtra({ items: [], more: null }); setAlerted(false); alert.clear(); }, [query]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTyped(q); }, [q]);

  const change = (next) => setParams(Object.fromEntries(Object.entries({ q, category, ...next }).filter(([, v]) => v)));
  const items = [...(data?.items || []), ...extra.items];
  const more = extra.more ?? data?.more;
  const loadMore = () => act.run(async () => {
    const page = await api(`/listings?${query}&before=${encodeURIComponent(items[items.length - 1].created_at)}`);
    setExtra((x) => ({ items: [...x.items, ...page.items], more: page.more }));
  });
  const looking = q || category;
  const addAlert = () => alert.run(async () => { await api("/alerts", { method: "POST", json: { words: q, category, radius, place } }); setAlerted(true); });

  return (
    <>
      {status === "out" && <Intro />}
      <Page>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          {status === "out" ? <h2 className="text-2xl sm:text-3xl">Free right now</h2> : <h1 className="text-3xl sm:text-4xl">Free right now</h1>}
          <button type="button" className="link min-h-[44px] text-left font-medium" onClick={() => setMoving(true)}>
            {place ? `${place.name.split(",")[0]}, within ${radius} km` : "Set your location"}
          </button>
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <form className="flex flex-1" role="search" onSubmit={(e) => { e.preventDefault(); change({ q: typed.trim() }); }}>
            <label className="sr-only" htmlFor="q">Search items</label>
            <input id="q" type="search" className="input border-r-0" placeholder="Search items" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={80} />
            <button className="btn" type="submit">Search</button>
          </form>
          <label className="sr-only" htmlFor="cat">Category</label>
          <select id="cat" className="input sm:w-56" value={category} onChange={(e) => change({ category: e.target.value })}>
            <option value="">All categories</option>
            {options?.categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        {looking && status === "in" && me.ready && place && (
          <div className="mt-3">
            {alerted ? <p role="status" className="py-2 font-medium text-navy">Done. We'll tell you when something matches.</p>
              : <button type="button" className="link py-2 font-medium" disabled={alert.busy} onClick={addAlert}>Tell me when something new matches</button>}
            <Problem error={alert.error} />
          </div>
        )}
        <div className="mt-7">
          {error && <Problem error={error} retry={reload} />}
          {!data && !error && <Loading />}
          {data && !items.length && (
            <Empty title={looking ? "Nothing matches yet" : "Nothing near you yet"}>
              <p>{looking ? "Try another word or a wider area. You can also post what you're looking for." : "Be the first to give something here, or look further away."}</p>
              <div className="mt-5 flex flex-wrap gap-3">
                {looking ? <Link to={`/wanted?new=${encodeURIComponent(q)}`} className="btn">Post what you need</Link> : <Link to="/give" className="btn">Give something</Link>}
                {looking && <button type="button" className="btn btn-line" onClick={() => setParams({})}>Clear search</button>}
                {place && <button type="button" className="btn btn-line" onClick={() => setMoving(true)}>Change area</button>}
              </div>
            </Empty>
          )}
          <div className="grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-5">
            {items.map((i) => <ItemCard key={i.id} item={i} />)}
          </div>
          {more && <button type="button" className="btn btn-line mt-10" disabled={act.busy} onClick={loadMore}>{act.busy ? "Loading" : "Show more"}</button>}
          <div className="mt-4"><Problem error={act.error} /></div>
        </div>
        {totals?.collected >= 10 && <p className="mt-12 border-t border-line pt-6 text-lg">{count(totals.collected, "thing has", "things have")} found a new home so far, from {count(totals.givers, "person", "people")}.</p>}
      </Page>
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
