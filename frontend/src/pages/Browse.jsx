import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import ItemCard from "@/components/ItemCard";
import { Empty, Loading, Page, Problem, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/useLoad";

export default function Browse() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const category = params.get("category") || "";
  const [typed, setTyped] = useState(q);
  const [extra, setExtra] = useState({ items: [], more: null });
  const { data: options } = useLoad("/options");
  const query = new URLSearchParams({ ...(q && { q }), ...(category && { category }) }).toString();
  const { data, error, reload } = useLoad(`/listings?${query}`);
  const act = useAction();

  useEffect(() => { setExtra({ items: [], more: null }); }, [query]);
  useEffect(() => { setTyped(q); }, [q]);

  const change = (next) => {
    const p = { q, category, ...next };
    setParams(Object.fromEntries(Object.entries(p).filter(([, v]) => v)));
  };
  const items = [...(data?.items || []), ...extra.items];
  const more = extra.more ?? data?.more;
  const loadMore = () => act.run(async () => {
    const page = await api(`/listings?${query}&before=${encodeURIComponent(items[items.length - 1].created_at)}`);
    setExtra((x) => ({ items: [...x.items, ...page.items], more: page.more }));
  });

  return (
    <Page>
      <h1 className="text-3xl sm:text-4xl">Free right now</h1>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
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
      <div className="mt-8">
        {error && <Problem error={error} retry={reload} />}
        {!data && !error && <Loading />}
        {data && !items.length && (q || category ? (
          <Empty title="Nothing matches yet">
            <p>Try another word, or look at everything.</p>
            <button type="button" className="link mt-3 py-2 font-medium text-ink" onClick={() => setParams({})}>Show everything</button>
          </Empty>
        ) : (
          <Empty title="Nothing here yet">
            <p>Be the first to give something. One good item gets a board going.</p>
            <Link to="/give" className="btn mt-5">Give something</Link>
          </Empty>
        ))}
        <div className="grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4">
          {items.map((i) => <ItemCard key={i.id} item={i} />)}
        </div>
        {more && <button type="button" className="btn btn-line mt-10" disabled={act.busy} onClick={loadMore}>{act.busy ? "Loading" : "Show more"}</button>}
        <div className="mt-4"><Problem error={act.error} /></div>
      </div>
    </Page>
  );
}
