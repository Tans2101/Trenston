import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Avatar from "@/components/Avatar";
import Gone from "@/components/Gone";
import ItemCard from "@/components/ItemCard";
import PlacePicker from "@/components/PlacePicker";
import { Confirm, Dialog, Empty, Loading, Page, Problem, Tag, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { ago, count, ITEM_LABEL, monthYear, pickupTime } from "@/lib/format";
import { saveFile } from "@/lib/file";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

const isExpired = (i) => i.status === "available" && new Date(i.expires_at) < new Date();
const GROUPS = [
  ["up", "Up now", (i) => i.status === "available" && !isExpired(i)],
  ["checking", "Being checked", (i) => i.status === "in_review"],
  ["reserved", "Reserved", (i) => i.status === "reserved"],
  ["gone", "Gone", (i) => i.status === "collected"],
  ["expired", "Expired", isExpired],
];
const daysLeft = (i) => Math.max(1, Math.ceil((new Date(i.expires_at) - Date.now()) / 86400000));

/** One line that tells the giver where this item stands. */
function standing(i) {
  if (i.status === "in_review") return "We're checking this one before others can see it";
  if (isExpired(i)) return "Came down after 30 days";
  if (i.status === "reserved") return i.picked ? `Promised to ${i.picked.name}${i.picked.pickup_at ? `, pickup ${pickupTime(i.picked.pickup_at)}` : ", no pickup time yet"}` : "Promised to someone";
  if (i.status === "collected") return `Gone ${ago(i.gone_at || i.created_at)}`;
  return `${i.waiting ? `${count(i.waiting, "person is", "people are")} asking` : "Nobody has asked yet"}, ${count(daysLeft(i), "day")} left`;
}

function Row({ item: i, reload, onGone }) {
  const act = useAction();
  const [shared, setShared] = useState(false);
  const share = () => act.run(async () => {
    const url = `${window.location.origin}/item/${i.id}`;
    if (navigator.share) { try { await navigator.share({ title: `Free: ${i.title}`, url }); } catch (e) { if (e.name !== "AbortError") throw e; } return; }
    await navigator.clipboard.writeText(url);
    setShared(true);
  });
  const small = "btn btn-line min-h-[40px] px-3.5 py-1.5 text-sm";
  return (
    <li className="flex gap-4 py-5 sm:gap-5">
      <Link to={`/item/${i.id}`} tabIndex={-1} aria-hidden className="h-24 w-24 shrink-0 overflow-hidden rounded-[10px] bg-mist sm:h-28 sm:w-28">{i.thumb && <img src={i.thumb} alt="" loading="lazy" className={`h-full w-full object-cover ${i.status === "collected" ? "opacity-55" : ""}`} />}</Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <h2 className="line-clamp-2 min-w-0 break-words text-lg font-semibold leading-snug tracking-tight"><Link className="hover:underline hover:underline-offset-4" to={`/item/${i.id}`}>{i.title}</Link></h2>
          <Tag strong={i.status === "reserved"}>{isExpired(i) ? "Expired" : ITEM_LABEL[i.status]}</Tag>
        </div>
        <p className={`mt-1 text-[0.9375rem] ${i.waiting && i.status === "available" ? "font-medium text-navy" : "text-gray"}`}>{standing(i)}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {i.status === "available" && !isExpired(i) && !!i.waiting && <Link className="btn min-h-[40px] px-3.5 py-1.5 text-sm" to={`/item/${i.id}`}>See who asked</Link>}
          {i.picked && <Link className="btn min-h-[40px] px-3.5 py-1.5 text-sm" to={`/messages/${i.picked.request_id}`}>Open chat</Link>}
          {isExpired(i) && <button type="button" className="btn min-h-[40px] px-3.5 py-1.5 text-sm" disabled={act.busy} onClick={() => act.run(async () => { await api(`/listings/${i.id}/renew`, { method: "POST" }); await reload(); })}>Put it back up</button>}
          {["available", "reserved"].includes(i.status) && <button type="button" className={small} onClick={() => onGone(i.id)}>Mark as gone</button>}
          {["available", "in_review"].includes(i.status) && <Link className={small} to={`/item/${i.id}/edit`}>Edit</Link>}
          {i.status === "available" && !isExpired(i) && <button type="button" className={small} onClick={share}>{shared ? "Link copied" : "Share"}</button>}
        </div>
        <Problem error={act.error} />
      </div>
    </li>
  );
}

function GoneDialog({ id, onClose, onDone }) {
  const { data } = useLoad(id ? `/listings/${id}` : null, 0, false);
  return <Dialog open={!!id} onClose={onClose} title="Has it gone?">{data ? <Gone item={data} onDone={onDone} /> : <Loading />}</Dialog>;
}

function Listings({ items, error, reload }) {
  const { refresh } = useSession();
  const [params, setParams] = useSearchParams();
  const [gone, setGone] = useState(null);
  if (!items) return error ? <Problem error={error} retry={reload} /> : <Loading />;
  if (!items.length) return <Empty title="Your shelf is empty"><p>List the first thing. It takes a photo and about a minute.</p><Link to="/give" className="btn mt-5">Give something away</Link></Empty>;
  // The usual three always show. The other two appear only when there is something in them.
  const groups = GROUPS.map(([key, name, test]) => ({ key, name, rows: items.filter(test) })).filter((g) => g.rows.length || !["checking", "expired"].includes(g.key));
  const open = groups.find((g) => g.key === params.get("list")) || groups.find((g) => g.rows.length);
  return (
    <>
      <div role="group" aria-label="Which listings" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {groups.map((g) => (
          <button key={g.key} type="button" aria-pressed={g === open} onClick={() => setParams({ list: g.key }, { replace: true })}
            className={`min-h-[44px] shrink-0 rounded-[10px] border px-4 text-[0.9375rem] font-medium ${g === open ? "border-navy bg-navy text-white" : "border-line hover:border-ink"}`}>{g.name} ({g.rows.length})</button>
        ))}
      </div>
      <Problem error={error} />
      {open.rows.length ? <ul className="mt-3 divide-y divide-line">{open.rows.map((i) => <Row key={i.id} item={i} reload={reload} onGone={setGone} />)}</ul>
        : <p className="py-10 text-gray">Nothing here right now.</p>}
      <GoneDialog id={gone} onClose={() => setGone(null)} onDone={async () => { setGone(null); await reload(); refresh(); }} />
    </>
  );
}

function Saved() {
  const { data, error, reload } = useLoad("/saves");
  if (!data) return error ? <Problem error={error} retry={reload} /> : <Loading />;
  if (!data.length) return <Empty title="Nothing saved yet"><p>See something you might want? Choose "Save" on the item and it'll wait for you here. Saving doesn't reserve it.</p><Link to="/" className="btn mt-5">See what's free</Link></Empty>;
  return <div className="grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 xl:grid-cols-5">{data.map((i) => <ItemCard key={i.id} item={i} />)}</div>;
}

/** What this person has asked for, including anything still being checked. */
function Asked() {
  const { data, error, reload } = useLoad("/wanted/mine");
  const [deleting, setDeleting] = useState(null);
  if (!data) return error ? <Problem error={error} retry={reload} /> : <Loading />;
  if (!data.length) return <Empty title="You haven't asked for anything"><p>Need something? Say what it is, and people nearby can offer you one.</p><Link to="/wanted?new=" className="btn mt-5">Ask for something</Link></Empty>;
  return (
    <>
      <ul className="divide-y divide-line border-y border-line">
        {data.map((w) => (
          <li key={w.id} className="flex items-start justify-between gap-4 py-4">
            <div className="min-w-0"><h2 className="break-words text-lg">{w.title}</h2>{w.note && <p className="break-words text-gray">{w.note}</p>}
              <p className="mt-1 text-sm text-gray">{w.status === "in_review" ? "Being checked" : w.area.split(",")[0]}, {ago(w.created_at)}</p></div>
            <button type="button" className="btn btn-line shrink-0" aria-label={`Delete ${w.title}`} onClick={() => setDeleting(w)}>Delete</button>
          </li>
        ))}
      </ul>
      <Link to="/wanted?new=" className="btn mt-6">Ask for something</Link>
      <Confirm open={!!deleting} onClose={() => setDeleting(null)} title="Delete this request?" action="Delete" danger onConfirm={async () => { await api(`/wanted/${deleting.id}`, { method: "DELETE" }); await reload(); }}>It comes down straight away. You can always ask again.</Confirm>
    </>
  );
}

function Settings() {
  const { me, refresh, signOut } = useSession();
  const { data: blocks, reload: reloadBlocks } = useLoad("/blocks");
  const { data: alerts, reload: reloadAlerts } = useLoad("/alerts");
  const [name, setName] = useState(me.name);
  const [asking, setAsking] = useState(null);
  const save = useAction();
  const patch = (json) => save.run(async () => { await api("/me", { method: "PATCH", json }); await refresh(); });
  return (
    <div className="max-w-xl">
        <form className="mt-2" onSubmit={(e) => { e.preventDefault(); patch({ name }); }}>
          <label className="label" htmlFor="name">Your name</label>
          <div className="flex gap-3"><input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} /><button className="btn btn-line" type="submit" disabled={save.busy || name === me.name}>Save</button></div>
        </form>
        <div className="mt-6"><PlacePicker value={me.place} label="Your location" onChange={(place) => patch({ place })} /></div>
          <label className="mt-6 flex gap-3"><input type="checkbox" className="mt-1 h-5 w-5 accent-navy" checked={me.email_updates} onChange={(e) => patch({ email_updates: e.target.checked })} />
            <span>{me.activity_emails ? "Email me about requests, messages and pickups" : "Email me when I have unread messages"}<span className="block text-sm text-gray">{me.email}</span></span></label>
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
        <Confirm open={asking === "delete"} onClose={() => setAsking(null)} title="Delete your account?" action="Delete account" danger onConfirm={async () => { await api("/me", { method: "DELETE" }); await signOut(); }}>Your items, photos and messages are deleted and open pickups are cancelled. This can't be undone.</Confirm>
    </div>
  );
}

export default function Account() {
  const { me } = useSession();
  const [params] = useSearchParams();
  const { data: items, error, reload } = useLoad("/listings/mine", 30000);
  const show = params.get("show");
  const up = items?.filter((i) => i.status === "available" && !isExpired(i)).length ?? 0;
  const tab = (on) => `inline-flex min-h-[48px] items-center border-b-2 ${on ? "border-navy font-semibold" : "border-transparent text-gray hover:text-ink"}`;
  return (
    <Page>
      <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-6">
        <div className="flex min-w-0 items-center gap-4 sm:gap-5">
          <Avatar name={me.shown_as} size="lg" />
          <div className="min-w-0">
            <h1 className="break-words text-3xl sm:text-4xl">{me.shown_as}</h1>
            <p className="mt-1 text-gray">{[me.place?.name.split(",")[0], me.since && `here since ${monthYear(me.since)}`].filter(Boolean).join(", ")}</p>
            <p className="mt-1 flex flex-wrap gap-x-5 text-sm"><Link className="link py-1.5" to={`/person/${me.id}`}>See your public page</Link>{me.is_admin && <Link to="/admin" className="link py-1.5">Admin</Link>}</p>
          </div>
        </div>
        <dl className="flex w-full divide-x divide-line rounded-[10px] border border-line sm:w-auto">
          {[["Up now", up], ["Given", me.given], ["Received", me.received]].map(([k, v]) => <div key={k} className="flex flex-1 flex-col-reverse px-5 py-3 sm:min-w-[6.5rem]"><dt className="text-sm text-gray">{k}</dt><dd className="text-2xl font-semibold tracking-tight">{v}</dd></div>)}
        </dl>
      </header>
      <nav aria-label="Your account" className="mt-8 flex gap-7 border-b border-line">
        {[["", "Giving"], ["asked", "Asked for"], ["saved", "Saved"], ["settings", "Settings"]].map(([key, name]) => { const on = (show || "") === key; return <Link key={key} to={`/account${key && `?show=${key}`}`} replace className={tab(on)} aria-current={on ? "page" : undefined}>{name}</Link>; })}
      </nav>
      <div className="mt-6">{show === "settings" ? <Settings /> : show === "saved" ? <Saved /> : show === "asked" ? <Asked /> : <Listings items={items} error={error} reload={reload} />}</div>
    </Page>
  );
}
