import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import PlacePicker from "@/components/PlacePicker";
import ReportDialog from "@/components/ReportDialog";
import { Confirm, Dialog, Empty, Loading, Page, Problem, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { ago, distance } from "@/lib/format";
import { usePlace } from "@/lib/place";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

function Form({ start, onDone }) {
  const { me } = useSession();
  const { place: looking } = usePlace();
  const { data: options } = useLoad("/options");
  const [f, setF] = useState({ title: start, note: "", category: "" });
  const [place, setPlace] = useState(me.place || looking);
  const act = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); act.run(async () => onDone(await api("/wanted", { method: "POST", json: { ...f, lat: place.lat, lng: place.lng, area: place.name } }))); }}>
      <div><label className="label" htmlFor="w-title">What do you need?</label><input id="w-title" className="input" value={f.title} onChange={set("title")} required minLength={3} maxLength={80} placeholder="Scientific calculator" /></div>
      <div><label className="label" htmlFor="w-note">How would it help? <span className="font-normal text-gray">(optional, others can see this)</span></label><textarea id="w-note" className="input min-h-[80px]" value={f.note} onChange={set("note")} maxLength={400} /></div>
      <div><label className="label" htmlFor="w-cat">Category</label><select id="w-cat" className="input" value={f.category} onChange={set("category")} required><option value="" disabled>Choose one</option>{options?.categories.map((c) => <option key={c}>{c}</option>)}</select></div>
      <PlacePicker value={place} onChange={setPlace} />
      <Problem error={act.error} />
      <button className="btn" type="submit" disabled={act.busy || !place}>{act.busy ? "Posting" : "Post it"}</button>
    </form>
  );
}

export default function Wanted() {
  const [params, setParams] = useSearchParams();
  const { status, me } = useSession();
  const { place, radius, query: at } = usePlace();
  const query = new URLSearchParams({ ...at, ...(place && { radius }) }).toString();
  const { data, error, reload } = useLoad(`/wanted?${query}`);
  const [extra, setExtra] = useState({ items: [], more: null });
  const [notice, setNotice] = useState("");
  const [reporting, setReporting] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const act = useAction();
  const start = params.get("new");
  const open = start !== null && status === "in" && me.ready;
  useEffect(() => { setExtra({ items: [], more: null }); }, [query, data]);
  if (start !== null && status === "out") return <Navigate to={`/login?next=${encodeURIComponent(`/wanted?new=${encodeURIComponent(start)}`)}`} replace />;
  if (start !== null && status === "in" && !me.ready) return <Navigate to={`/welcome?next=${encodeURIComponent(`/wanted?new=${encodeURIComponent(start)}`)}`} replace />;
  const items = [...(data?.items || []), ...extra.items];
  const more = extra.more ?? data?.more;
  return (
    <Page narrow>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-3xl sm:text-4xl">What people need</h1><p className="mt-2 text-gray">Have one of these{place ? ` near ${place.name.split(",")[0]}` : ""}? You could make someone's week.</p></div>
        <button type="button" className="btn" onClick={() => setParams({ new: "" })}>Ask for something</button>
      </div>
      <p role="status" className={notice ? "mt-5 border-l-4 border-navy bg-navy-soft px-4 py-3" : ""}>{notice}</p>
      <div className="mt-7">
        <Problem error={error || act.error} retry={error && reload} />
        {!data && !error && <Loading />}
        {data && !items.length && <Empty title="Nobody's asked for anything yet"><p>Say what you need. People nearby will see it, and replies land in your inbox.</p></Empty>}
        <ul className="divide-y divide-line border-y border-line empty:hidden">
          {items.map((w) => (
            <li key={w.id} className="flex flex-col gap-3 py-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h2 className="break-words text-lg">{w.title}</h2>
                {w.note && <p className="mt-1 whitespace-pre-wrap break-words">{w.note}</p>}
                <p className="mt-1 text-sm text-gray">{w.mine ? "You" : w.person.name}, {distance(w)}, {ago(w.created_at)}
                  {!w.mine && status === "in" && me.ready && <button type="button" className="link ml-3 py-1" onClick={() => setReporting(w.id)}>Report</button>}
                  {!w.mine && status === "in" && me.is_admin && <button type="button" className="link ml-3 py-1" onClick={() => setDeleting(w)}>Remove</button>}</p>
              </div>
              {w.mine ? <button type="button" className="btn btn-line shrink-0" onClick={() => setDeleting(w)}>Delete</button>
                : <Link className="btn btn-line shrink-0" to={`/give?wanted=${w.id}`}>I can give one</Link>}
            </li>
          ))}
        </ul>
        {more && <button type="button" className="btn btn-line mt-8" disabled={act.busy} onClick={() => act.run(async () => { const p = await api(`/wanted?${query}&before=${encodeURIComponent(items[items.length - 1].created_at)}`); setExtra((x) => ({ items: [...x.items, ...p.items], more: p.more })); })}>Show more</button>}
      </div>
      <Dialog open={open} onClose={() => setParams({})} title="What would help you?">
        <Form start={start || ""} onDone={async (w) => { setParams({}); setNotice(w.status === "in_review" ? "Someone will check your post before others can see it." : "It's up. Check your inbox for replies."); await reload(); }} />
      </Dialog>
      <Confirm open={!!deleting} onClose={() => setDeleting(null)} title={deleting?.mine === false ? "Remove this request?" : "Delete this request?"} action={deleting?.mine === false ? "Remove" : "Delete"} danger
        onConfirm={async () => { await (deleting.mine ? api(`/wanted/${deleting.id}`, { method: "DELETE" }) : api(`/admin/posts/wanted/${deleting.id}/remove`, { method: "POST" })); await reload(); }}>
        {deleting?.mine === false ? "It comes down for everyone, and they're told it broke the rules." : "It comes down straight away. You can always ask again."}
      </Confirm>
      <ReportDialog open={!!reporting} onClose={() => setReporting(null)} kind="wanted" targetId={reporting} />
    </Page>
  );
}
