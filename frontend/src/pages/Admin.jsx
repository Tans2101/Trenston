import { useState } from "react";
import { Navigate } from "react-router-dom";
import { Confirm, Loading, Page, Problem, Tag, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { ago, count, ITEM_LABEL } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

const lines = (s) => s.split("\n").map((x) => x.trim()).filter(Boolean);

function CommunityForm({ start, onSave, action }) {
  const [f, setF] = useState({ name: start?.name || "", spots: start?.pickup_spots.join("\n") || "", domains: start?.email_domains.join("\n") || "" });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const act = useAction();
  const uid = start?.id || "new";
  return (
    <form className="max-w-xl space-y-4" onSubmit={(e) => { e.preventDefault(); act.run(async () => { await onSave({ name: f.name, pickup_spots: lines(f.spots), email_domains: lines(f.domains) }); if (!start) setF({ name: "", spots: "", domains: "" }); }); }}>
      <div><label className="label" htmlFor={`n-${uid}`}>Name</label><input id={`n-${uid}`} className="input" value={f.name} onChange={set("name")} required minLength={2} maxLength={80} /></div>
      <div><label className="label" htmlFor={`s-${uid}`}>Pickup spots, one per line</label><textarea id={`s-${uid}`} className="input min-h-[96px]" value={f.spots} onChange={set("spots")} required placeholder={"Main gate\nLibrary desk"} /></div>
      <div><label className="label" htmlFor={`d-${uid}`}>Only allow these email domains <span className="font-normal text-gray">(optional, one per line)</span></label><textarea id={`d-${uid}`} className="input" value={f.domains} onChange={set("domains")} placeholder="school.edu.ph" /></div>
      <Problem error={act.error} />
      <button className="btn" type="submit" disabled={act.busy}>{action}</button>
    </form>
  );
}

function Community({ c, reload }) {
  const act = useAction();
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/join/${c.code}`;
  const rate = c.posted ? `${Math.round((c.collected / c.posted) * 100)}%` : "No items yet";
  const facts = [["Members", c.members], ["Items posted", c.posted], ["Collected", c.collected], ["Share collected", rate], ["Gave more than once", c.repeat_givers]];
  return (
    <li className="border border-line p-5 sm:p-6">
      <h3 className="text-xl font-semibold tracking-tight">{c.name}</h3>
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-5">{facts.map(([k, v]) => <div key={k}><dt className="text-sm text-gray">{k}</dt><dd className="mt-0.5 text-lg font-semibold">{v}</dd></div>)}</dl>
      <p className="mt-5 break-all border-t border-line pt-4">Invite link: <span className="font-medium">{link}</span></p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" className="btn" onClick={() => act.run(async () => { await navigator.clipboard.writeText(link); setCopied(true); })}>{copied ? "Copied" : "Copy invite"}</button>
        <button type="button" className="btn btn-line" onClick={() => act.run(async () => { await api(`/admin/communities/${c.id}/new-code`, { method: "POST" }); setCopied(false); await reload(); })}>Replace invite code</button>
        <button type="button" className="btn btn-line" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? "Close" : "Edit"}</button>
      </div>
      <div className="mt-3"><Problem error={act.error} /></div>
      {editing && <div className="mt-5 border-t border-line pt-5"><CommunityForm start={c} action="Save" onSave={async (json) => { await api(`/admin/communities/${c.id}`, { method: "PUT", json }); setEditing(false); await reload(); }} /></div>}
    </li>
  );
}

export default function Admin() {
  const { me } = useSession();
  const allowed = me.is_admin;
  const all = useLoad(allowed ? "/admin/overview" : null);
  const queue = useLoad(allowed ? "/admin/queue" : null, 30000);
  const [banning, setBanning] = useState(null);
  const act = useAction();
  if (!allowed) return <Navigate to="/browse" replace />;
  const go = (path) => act.run(async () => { await api(path, { method: "POST" }); await queue.reload(); });
  const q = queue.data;
  return (
    <Page>
      <h1 className="text-3xl sm:text-4xl">Admin</h1>
      <Problem error={all.error || queue.error || act.error} />
      <section className="mt-9">
        <h2 className="text-2xl">Needs a look</h2>
        {!q ? <Loading /> : !q.held.length && !q.reports.length ? <p className="mt-3 text-gray">Nothing waiting.</p> : (
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {q.held.map((i) => (
              <li key={i.id} className="flex flex-col gap-4 py-5 sm:flex-row">
                <img src={i.photos[0]} alt={i.title} className="h-36 w-48 bg-mist object-contain" />
                <div className="min-w-0 flex-1">
                  <Tag>Item on hold</Tag><p className="mt-2 break-words font-semibold">{i.title}</p><p className="whitespace-pre-wrap break-words text-gray">{i.description}</p>
                  <p className="text-sm text-gray">{i.giver.name}, {ago(i.created_at)}</p>
                  <div className="mt-3 flex flex-wrap gap-3"><button type="button" className="btn" disabled={act.busy} onClick={() => go(`/admin/listings/${i.id}/approve`)}>Approve</button>
                    <button type="button" className="btn btn-danger" disabled={act.busy} onClick={() => go(`/admin/listings/${i.id}/remove`)}>Remove item</button></div>
                </div>
              </li>
            ))}
            {q.reports.map((r) => (
              <li key={r.id} className="py-5">
                <Tag strong>{r.kind === "listing" ? "Item reported" : "Chat reported"}</Tag>
                <p className="mt-2 font-semibold">{r.reason}</p>
                {r.details && <p className="whitespace-pre-wrap break-words">{r.details}</p>}
                <p className="text-sm text-gray">About {r.about.name}, reported by {r.reporter.name}, {ago(r.created_at)}{r.listing ? `. Item: ${r.listing.title} (${ITEM_LABEL[r.listing.status].toLowerCase()})` : ""}</p>
                {r.messages && <details className="mt-3"><summary className="cursor-pointer py-2 font-medium">Read the chat ({count(r.messages.length, "message")})</summary><ol className="mt-2 space-y-1 border-l-2 border-line pl-4">{r.messages.map((m, i) => <li key={i} className="break-words"><span className="font-medium">{m.from}:</span> {m.body}</li>)}</ol></details>}
                <div className="mt-3 flex flex-wrap gap-3">
                  <button type="button" className="btn btn-line" disabled={act.busy} onClick={() => go(`/admin/reports/${r.id}/close`)}>Close report</button>
                  {r.listing && r.listing.status !== "removed" && <button type="button" className="btn btn-danger" disabled={act.busy} onClick={() => go(`/admin/listings/${r.listing.id}/remove`)}>Remove item</button>}
                  <button type="button" className="btn btn-danger" onClick={() => setBanning(r.about)}>Ban {r.about.name}</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="mt-14">
        <h2 className="text-2xl">Communities</h2>
        {!all.data ? <Loading /> : <ul className="mt-5 space-y-5">{all.data.communities.map((c) => <Community key={c.id} c={c} reload={all.reload} />)}</ul>}
        <h3 className="mb-4 mt-10 text-xl font-semibold tracking-tight">Add a community</h3>
        <CommunityForm action="Create community" onSave={async (json) => { await api("/admin/communities", { method: "POST", json }); await all.reload(); }} />
      </section>
      <Confirm open={!!banning} onClose={() => setBanning(null)} title={`Ban ${banning?.name}?`} action="Ban" danger onConfirm={async () => { await api(`/admin/users/${banning.id}/ban`, { method: "POST" }); await queue.reload(); await all.reload(); }}>They lose access, their items are removed and their pickups are cancelled.</Confirm>
    </Page>
  );
}
