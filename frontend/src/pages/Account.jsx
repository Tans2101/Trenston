import { useState } from "react";
import { Link } from "react-router-dom";
import ItemCard from "@/components/ItemCard";
import PlacePicker from "@/components/PlacePicker";
import { Confirm, Loading, Page, Problem, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { count } from "@/lib/format";
import { saveFile } from "@/lib/file";
import { usePlace } from "@/lib/place";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

export default function Account() {
  const { me, refresh, signOut } = useSession();
  const { setPlace } = usePlace();
  const { data: items, error, reload } = useLoad("/listings/mine");
  const { data: blocks, reload: reloadBlocks } = useLoad("/blocks");
  const { data: alerts, reload: reloadAlerts } = useLoad("/alerts");
  const [name, setName] = useState(me.name);
  const [asking, setAsking] = useState(null);
  const save = useAction();
  const patch = (json) => save.run(async () => { await api("/me", { method: "PATCH", json }); await refresh(); });
  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl">{me.shown_as}</h1>
          <p className="mt-2 text-gray">{count(me.given, "item")} given away, {count(me.received, "item")} received</p>
        </div>
        {me.is_admin && <Link to="/admin" className="btn btn-line">Admin</Link>}
      </div>

      <section className="mt-10">
          <h2 className="text-2xl">Your items</h2>
          <div className="mt-5">
            <Problem error={error} retry={reload} />
            {!items && !error && <Loading />}
            {items && !items.length && <p className="text-gray">Nothing here yet. <Link className="link" to="/give">Give something away</Link></p>}
            <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4 xl:grid-cols-5">
              {items?.map((i) => <ItemCard key={i.id} item={i} note={i.status === "available" ? (new Date(i.expires_at) < new Date() ? "Expired. Open it to put it back up" : i.waiting ? `${count(i.waiting, "person", "people")} waiting for an answer` : "No requests yet") : i.area.split(",")[0]} />)}
            </div>
          </div>
      </section>

      <section className="mt-14 max-w-xl border-t border-line pt-8">
        <h2 className="text-2xl">Settings</h2>
        <form className="mt-5" onSubmit={(e) => { e.preventDefault(); patch({ name }); }}>
          <label className="label" htmlFor="name">Your name</label>
          <div className="flex gap-3"><input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} /><button className="btn btn-line" type="submit" disabled={save.busy || name === me.name}>Save</button></div>
        </form>
        <div className="mt-6"><PlacePicker value={me.place} label="Your location" onChange={(place) => { setPlace(place); patch({ place }); }} /></div>
        {me.activity_emails ? (
          <label className="mt-6 flex gap-3"><input type="checkbox" className="mt-1 h-5 w-5 accent-navy" checked={me.email_updates} onChange={(e) => patch({ email_updates: e.target.checked })} />
            <span>Email me about requests, messages and pickups<span className="block text-sm text-gray">{me.email}</span></span></label>
        ) : <p className="mt-6"><span className="label">Your email</span>{me.email}</p>}
        <div className="mt-4"><Problem error={save.error} /></div>
        {!!alerts?.length && (
          <div className="mt-8"><h3 className="font-semibold">Your alerts</h3>
            <ul className="mt-2 divide-y divide-line border-y border-line">{alerts.map((a) => <li key={a.id} className="flex items-center justify-between gap-4 py-2"><span className="min-w-0 break-words">{[a.words, a.category].filter(Boolean).join(" in ")}<span className="block text-sm text-gray">Within {a.radius} km of {a.area.split(",")[0]}</span></span><button type="button" className="link py-2 text-sm" onClick={() => save.run(async () => { await api(`/alerts/${a.id}`, { method: "DELETE" }); await reloadAlerts(); })}>Remove</button></li>)}</ul></div>
        )}
        {!!blocks?.length && (
          <div className="mt-8"><h3 className="font-semibold">People you've blocked</h3>
            <ul className="mt-2 divide-y divide-line border-y border-line">{blocks.map((b) => <li key={b.id} className="flex items-center justify-between py-2">{b.name}<button type="button" className="link py-2 text-sm" onClick={() => save.run(async () => { await api(`/blocks/${b.id}`, { method: "DELETE" }); await reloadBlocks(); })}>Unblock</button></li>)}</ul></div>
        )}
        <div className="mt-10 flex flex-wrap gap-3">
          <button type="button" className="btn btn-line" onClick={signOut}>Sign out</button>
          <button type="button" className="btn btn-line" onClick={() => save.run(async () => saveFile("my-data.json", JSON.stringify(await api("/me/data"), null, 2), "application/json"))}>Download my data</button>
          <button type="button" className="btn btn-danger" onClick={() => setAsking("delete")}>Delete account</button>
        </div>
      </section>
      <Confirm open={asking === "delete"} onClose={() => setAsking(null)} title="Delete your account?" action="Delete account" danger onConfirm={async () => { await api("/me", { method: "DELETE" }); await signOut(); }}>Your items, photos and messages are deleted and open pickups are cancelled. This can't be undone.</Confirm>
    </Page>
  );
}
