import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Confirm, Loading, Page, Problem, Tag, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { saveFile } from "@/lib/file";
import { ago, count, ITEM_LABEL } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

const SERVICES = [["database", "Database"], ["photos", "Photo storage"], ["sign_in", "Sign-in"], ["email", "Email"], ["photo_help", "AI photo help"]];

function Services() {
  const { data, error, reload } = useLoad("/admin/services");
  return (
    <section className="mt-14">
      <div className="flex flex-wrap items-end justify-between gap-4"><h2 className="text-2xl">Is everything working?</h2><button type="button" className="btn btn-line" onClick={reload}>Check again</button></div>
      <div className="mt-4"><Problem error={error} /></div>
      {!data && !error && <Loading />}
      {data && <ul className="mt-4 divide-y divide-line border-y border-line">{SERVICES.map(([k, name]) => <li key={k} className="flex flex-wrap justify-between gap-x-6 py-3"><span className="font-semibold">{name}</span><span className={data[k] === "ok" ? "text-navy" : data[k] === "off" ? "text-gray" : "text-danger"}>{data[k] === "ok" ? "Working" : data[k] === "off" ? "Turned off" : data[k]}</span></li>)}</ul>}
    </section>
  );
}

export default function Admin() {
  const { me } = useSession();
  const allowed = me.is_admin;
  const all = useLoad(allowed ? "/admin/overview" : null);
  const queue = useLoad(allowed ? "/admin/queue" : null, 30000);
  const [banning, setBanning] = useState(null);
  const act = useAction();
  if (!allowed) return <Navigate to="/" replace />;
  const go = (path) => act.run(async () => { await api(path, { method: "POST" }); await queue.reload(); await all.reload(); });
  const q = queue.data;
  return (
    <Page>
      <h1 className="text-3xl sm:text-4xl">Admin</h1>
      <Problem error={all.error || queue.error || act.error} />
      <section className="mt-9">
        <h2 className="text-2xl">Needs a look</h2>
        {!q ? <Loading /> : !q.held.length && !q.wanted.length && !q.reports.length ? <p className="mt-3 text-gray">Nothing waiting.</p> : (
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {q.held.map((i) => (
              <li key={i.id} className="flex flex-col gap-4 py-5 sm:flex-row">
                <img src={i.photos[0]} alt={i.title} className="h-36 w-48 bg-mist object-contain" />
                <div className="min-w-0 flex-1">
                  <Tag>Item on hold</Tag><p className="mt-2 break-words font-semibold">{i.title}</p><p className="whitespace-pre-wrap break-words text-gray">{i.description}</p>
                  <p className="text-sm text-gray">{i.giver.name}, {ago(i.created_at)}</p>
                  <div className="mt-3 flex flex-wrap gap-3"><button type="button" className="btn" disabled={act.busy} onClick={() => go(`/admin/posts/listing/${i.id}/approve`)}>Approve</button>
                    <button type="button" className="btn btn-danger" disabled={act.busy} onClick={() => go(`/admin/posts/listing/${i.id}/remove`)}>Remove item</button></div>
                </div>
              </li>
            ))}
            {q.wanted.map((w) => (
              <li key={w.id} className="py-5"><Tag>Request on hold</Tag><p className="mt-2 break-words font-semibold">{w.title}</p><p className="whitespace-pre-wrap break-words text-gray">{w.note}</p>
                <div className="mt-3 flex flex-wrap gap-3"><button type="button" className="btn" disabled={act.busy} onClick={() => go(`/admin/posts/wanted/${w.id}/approve`)}>Approve</button><button type="button" className="btn btn-danger" disabled={act.busy} onClick={() => go(`/admin/posts/wanted/${w.id}/remove`)}>Remove post</button></div></li>
            ))}
            {q.reports.map((r) => (
              <li key={r.id} className="py-5">
                {r.urgent && <span className="mr-2"><Tag strong>Urgent</Tag></span>}
                <Tag strong>{{ listing: "Item reported", wanted: "Request reported", conversation: "Chat reported" }[r.kind]}</Tag>
                <p className="mt-2 font-semibold">{r.reason}</p>
                {r.details && <p className="whitespace-pre-wrap break-words">{r.details}</p>}
                <p className="text-sm text-gray">About {r.about.name}, reported by {r.reporter.name}, {ago(r.created_at)}{r.post ? `. Post: ${r.post.title} (${(ITEM_LABEL[r.post.status] || r.post.status).toLowerCase()})` : ""}</p>
                {r.post?.text && <p className="mt-1 whitespace-pre-wrap break-words text-gray">{r.post.text}</p>}
                {!!r.post?.photos?.length && <details className="mt-3"><summary className="cursor-pointer py-2 font-medium">See the photos ({r.post.photos.length})</summary><div className="mt-2 flex flex-wrap gap-3">{r.post.photos.map((p) => <img key={p} src={p} alt="Reported" className="h-36 w-48 bg-mist object-contain" />)}</div></details>}
                {r.messages && <details className="mt-3"><summary className="cursor-pointer py-2 font-medium">Read the chat ({count(r.messages.length, "message")})</summary><ol className="mt-2 space-y-1 border-l-2 border-line pl-4">{r.messages.map((m, i) => <li key={i} className="break-words"><span className="font-medium">{m.from}:</span> {m.body}</li>)}</ol></details>}
                <div className="mt-3 flex flex-wrap gap-3">
                  <button type="button" className="btn btn-line" disabled={act.busy} onClick={() => go(`/admin/reports/${r.id}/close`)}>Close report</button>
                  {r.post && r.post.status !== "removed" && <button type="button" className="btn btn-danger" disabled={act.busy} onClick={() => go(`/admin/posts/${r.kind}/${r.post.id}/remove`)}>Remove post</button>}
                  <button type="button" className="btn btn-danger" onClick={() => setBanning(r.about)}>Ban {r.about.name}</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {!!q?.donate.length && (
        <section className="mt-14">
          <h2 className="text-2xl">OK to donate</h2>
          <p className="mt-1 text-gray">Still available, and the giver is happy for it to be donated. Message them from the item.</p>
          <ul className="mt-4 divide-y divide-line border-y border-line">{q.donate.map((i) => <li key={i.id} className="flex items-center gap-4 py-3"><img src={i.thumb} alt="" className="h-14 w-14 rounded-md object-cover" /><div className="min-w-0"><Link className="link break-words" to={`/item/${i.id}`}>{i.title}</Link><p className="text-sm text-gray">{i.giver.name}, {i.area}, {ago(i.created_at)}</p></div></li>)}</ul>
        </section>
      )}
      <section className="mt-14">
        <div className="flex flex-wrap items-end justify-between gap-4"><h2 className="text-2xl">Numbers</h2>
          <button type="button" className="btn btn-line" disabled={act.busy} onClick={() => act.run(async () => saveFile("items.csv", await api("/admin/items.csv", { text: true }), "text/csv"))}>Download spreadsheet</button></div>
        {!all.data ? <Loading /> : (
          <>
            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line py-6 sm:grid-cols-4">
              {[["Members", all.data.members], ["Joined this week", all.data.members_week], ["Items posted", all.data.posted], ["Posted this week", all.data.posted_week], ["Collected", all.data.collected],
                ["Share collected", all.data.posted ? `${Math.round((all.data.collected / all.data.posted) * 100)}%` : "No items yet"], ["Gave more than once", all.data.repeat_givers], ["Open requests", all.data.wanted]]
                .map(([k, v]) => <div key={k}><dt className="text-sm text-gray">{k}</dt><dd className="mt-0.5 text-2xl font-semibold tracking-tight">{v}</dd></div>)}
            </dl>
            <div className="mt-8 grid gap-10 sm:grid-cols-2">
              <div><h3 className="font-semibold">Where items are</h3><ul className="mt-2 divide-y divide-line border-y border-line empty:hidden">{all.data.areas.map((a) => <li key={a.name} className="flex justify-between py-2"><span>{a.name}</span><span>{a.n}</span></li>)}</ul></div>
              {!!all.data.banned.length && <div><h3 className="font-semibold">Banned</h3><ul className="mt-2 divide-y divide-line border-y border-line">{all.data.banned.map((b) => <li key={b.id} className="flex items-center justify-between py-2">{b.name}<button type="button" className="link py-2 text-sm" disabled={act.busy} onClick={() => go(`/admin/users/${b.id}/unban`)}>Let back in</button></li>)}</ul></div>}
              <div><h3 className="font-semibold">Admin actions</h3><ul className="mt-2 divide-y divide-line border-y border-line empty:hidden">{all.data.log.map((l, n) => <li key={n} className="break-words py-2">{l.action}: {l.target}<span className="block text-sm text-gray">{l.by}, {ago(l.created_at)}</span></li>)}</ul></div>
            </div>
          </>
        )}
      </section>
      <Services />
      <Confirm open={!!banning} onClose={() => setBanning(null)} title={`Ban ${banning?.name}?`} action="Ban" danger onConfirm={async () => { await api(`/admin/users/${banning.id}/ban`, { method: "POST" }); await queue.reload(); await all.reload(); }}>They lose access, their items are removed and their pickups are cancelled.</Confirm>
    </Page>
  );
}
