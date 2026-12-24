import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { describe } from "@/components/Layout";
import ReportDialog from "@/components/ReportDialog";
import { Confirm, Dialog, Loading, Page, Problem, Tag, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { ago, count, distance, history, ITEM_LABEL, monthYear, REQUEST_LABEL } from "@/lib/format";
import { usePlace } from "@/lib/place";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

const given = (p) => [p.given ? `${count(p.given, "item")} given away` : "new here", p.given && p.since && `here since ${monthYear(p.since)}`].filter(Boolean).join(", ");

function Share({ title }) {
  const [done, setDone] = useState(false);
  const act = useAction();
  const share = () => act.run(async () => {
    const url = window.location.href;
    if (navigator.share) { try { await navigator.share({ title: `Free: ${title}`, url }); } catch (e) { if (e.name !== "AbortError") throw e; } return; }
    await navigator.clipboard.writeText(url);
    setDone(true);
  });
  return <button type="button" className="link py-2" onClick={share}>{done ? "Link copied" : "Share"}</button>;
}

function Ask({ item, reload }) {
  const [message, setMessage] = useState("");
  const act = useAction();
  const { status, me } = useSession();
  const mine = item.my_request;
  const next = encodeURIComponent(`/item/${item.id}`);
  if (!(status === "in" && me.ready) && item.status === "available") {
    return <div className="rounded-[10px] border border-line p-5"><p className="font-semibold">Could you use this?</p><p className="mt-1 text-gray">Tell {item.giver.name} what you'd do with it. {status === "in" ? "Finish setting up first." : "You'll need a free account."}</p><Link className="btn mt-4" to={status === "in" ? `/welcome?next=${next}` : `/sign-up?next=${next}`}>Message {item.giver.name}</Link></div>;
  }
  if (item.status === "collected" && mine?.status !== "collected") return <div className="rounded-[10px] bg-mist p-5"><p className="font-semibold">This one has gone.</p><p className="mt-1 text-gray">It found a new home. There's always another.</p><Link className="btn mt-4" to="/">See what's still here</Link></div>;
  if (mine && mine.status !== "withdrawn") {
    return (
      <div className="rounded-[10px] border border-navy p-5">
        <p className="font-semibold">{mine.status === "accepted" ? "You've been picked" : mine.status === "pending" ? `You've messaged ${item.giver.name}` : REQUEST_LABEL[mine.status]}</p>
        <p className="mt-1 text-gray">{mine.status === "pending" ? "Keep talking in the chat. They pick who gets it." : mine.status === "accepted" ? "Agree a time to meet in the chat." : mine.status === "collected" ? "It's yours. Enjoy it." : "Good things keep turning up. Have another look."}</p>
        <Link to={`/messages/${mine.id}`} className="btn mt-4">Open chat</Link>
      </div>
    );
  }
  if (item.status !== "available") return <p className="rounded-[10px] border border-line p-5 text-gray">Someone got here first. If their plans fall through, it goes back up.</p>;
  return (
    <form className="rounded-[10px] border border-line p-5" onSubmit={(e) => { e.preventDefault(); act.run(async () => { await api(`/listings/${item.id}/requests`, { method: "POST", json: { message } }); await reload(); }); }}>
      <label className="label" htmlFor="message">Message {item.giver.name}</label>
      <textarea id="message" className="input min-h-[96px]" value={message} onChange={(e) => setMessage(e.target.value)} required maxLength={1000} placeholder="Hi! I'd use it for... I could pick it up on..." />
      <div className="mt-3"><Problem error={act.error} /></div>
      <button className="btn mt-3" type="submit" disabled={act.busy}>{act.busy ? "Sending" : "Send message"}</button>
      <p className="mt-3 text-sm text-gray">{item.giver.name} picks who gets it. A reason and a day help.</p>
    </form>
  );
}

function Requests({ item, reload }) {
  const navigate = useNavigate();
  const { refresh } = useSession();
  const act = useAction();
  const go = (id, action) => act.run(async () => {
    try { await api(`/requests/${id}/${action}`, { method: "POST" }); } finally { await reload(); refresh(); }
    if (action === "accept") navigate(`/messages/${id}`);
  });
  const waiting = item.requests.filter((r) => r.status === "pending");
  const others = item.requests.filter((r) => !["pending", "withdrawn"].includes(r.status));
  return (
    <section>
      <h2 className="text-xl">{waiting.length ? `${count(waiting.length, "person", "people")} asked for this` : "Who asked for this"}</h2>
      <div className="mt-3"><Problem error={act.error} /></div>
      {!item.requests.length && <p className="mt-2 text-gray">Nobody yet. They'll show up here and in your inbox.</p>}
      <ul className="mt-3 divide-y divide-line border-y border-line empty:hidden">
        {waiting.map((r) => (
          <li key={r.id} className="py-4">
            <p className="font-semibold">{r.person.name} <span className="font-normal text-gray">asked {ago(r.created_at)}</span></p>
            <p className="text-sm text-gray">{history(r.person)}</p>
            <p className="mt-1 whitespace-pre-wrap break-words">{r.message}</p>
            {item.status === "available" && (
              <div className="mt-3 flex flex-wrap gap-3">
                <button type="button" className="btn" disabled={act.busy} onClick={() => go(r.id, "accept")}>Pick {r.person.name}</button>
                <button type="button" className="btn btn-line" disabled={act.busy} onClick={() => go(r.id, "decline")}>No thanks</button>
                <Link className="link self-center py-2" to={`/messages/${r.id}`}>Reply</Link>
              </div>
            )}
          </li>
        ))}
        {others.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-4 py-3">
            <Link className="link py-2" to={`/messages/${r.id}`}>{r.person.name}</Link><Tag strong={r.status === "accepted"}>{REQUEST_LABEL[r.status]}</Tag>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The giver's own contact details, shown only to people the giver allowed. */
function Contact({ item, canSee }) {
  const [shown, setShown] = useState("");
  const act = useAction();
  if (!item.contact_for || item.status !== "available") return null;
  if (item.contact_for === "picked") return <p className="mt-4 text-sm text-gray">{item.giver.name} shares contact details with whoever is picked.</p>;
  if (!canSee) return <p className="mt-4 text-sm text-gray">{item.giver.name} also left contact details. Sign in to see them.</p>;
  return (
    <div className="mt-4">
      {shown ? <p className="break-words"><span className="text-gray">Contact:</span> <span className="font-semibold">{shown}</span></p>
        : <button type="button" className="link py-2 font-medium" disabled={act.busy} onClick={() => act.run(async () => setShown((await api(`/listings/${item.id}/contact`)).contact))}>Show contact details</button>}
      <Problem error={act.error} />
    </div>
  );
}

function Gone({ item, onDone }) {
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

export default function Item() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { status, me, refresh } = useSession();
  const { query: at } = usePlace();
  const { data: item, error, reload } = useLoad(`/listings/${id}?${new URLSearchParams(at)}`, 30000);
  const [shown, setShown] = useState(0);
  const [asking, setAsking] = useState(null);
  const renew = useAction();
  const [title, about, up] = [item?.title, item && `Free in ${item.area}. ${item.description || item.condition}`.slice(0, 160), item?.status === "available"];
  useEffect(() => { describe({ title: title ? `Free: ${title} | Trenston` : "Trenston", about, path: `/item/${id}`, hide: !up }); }, [title, about, up, id]);
  if (!item) return <Page>{error ? <><Problem error={error} /><Link className="link mt-5 inline-block py-2" to="/">Look around</Link></> : <Loading />}</Page>;
  if (error?.status === 404) return <Page><Problem error={error} /><Link className="link mt-5 inline-block py-2" to="/">Look around</Link></Page>;
  const expired = new Date(item.expires_at) < new Date();
  return (
    <Page>
      <div className="grid gap-8 lg:grid-cols-[1.25fr_1fr] lg:gap-12">
        <div className="min-w-0">
          <div className="aspect-[4/3] overflow-hidden rounded-[10px] bg-mist"><img src={item.photos[Math.min(shown, item.photos.length - 1)]} alt={item.title} className="h-full w-full object-contain" /></div>
          {item.photos.length > 1 && (
            <div className="mt-3 flex gap-3">
              {item.photos.map((p, i) => (
                <button key={i} type="button" aria-label={`Show photo ${i + 1}`} aria-pressed={i === shown} onClick={() => setShown(i)}
                  className={`h-16 w-20 border-2 ${i === shown ? "border-navy" : "border-transparent"}`}><img src={p} alt="" className="h-full w-full object-cover" /></button>
              ))}
            </div>
          )}
        </div>
        <div className="min-w-0">
          {(item.status !== "available" || expired) && <Tag strong>{expired && item.status === "available" ? "Expired" : ITEM_LABEL[item.status]}</Tag>}
          <h1 className="display mt-2 break-words text-4xl leading-[1.08]">{item.title}</h1>
          <p className="mt-2 text-xl font-semibold text-navy">Free</p>
          {item.description && <p className="mt-4 whitespace-pre-wrap break-words leading-relaxed">{item.description}</p>}
          <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-y border-line py-4 text-[0.9375rem]">
            <dt className="text-gray">Condition</dt><dd>{item.condition}</dd>
            <dt className="text-gray">Category</dt><dd>{item.category}</dd>
            <dt className="text-gray">Where</dt><dd>{item.area}{item.km && !item.mine ? `, ${distance(item).toLowerCase()}` : ""}</dd>
            <dt className="text-gray">Giver</dt><dd>{item.mine ? "You" : `${item.giver.name}, ${given(item.giver)}`}</dd>
            <dt className="text-gray">Posted</dt><dd>{ago(item.created_at)}</dd>
          </dl>
          <div className="mt-6">
            {item.mine ? (
              <>
                {item.status === "in_review" && <p className="mb-6 border-l-4 border-navy bg-navy-soft px-4 py-3">Someone is checking this item before others can see it. It may contain something that isn't allowed.</p>}
                <Requests item={item} reload={reload} />
                <div className="mt-6 flex flex-wrap gap-3">
                  {expired && item.status === "available" && <button type="button" className="btn" disabled={renew.busy} onClick={() => renew.run(async () => { await api(`/listings/${id}/renew`, { method: "POST" }); await reload(); })}>Put it back up</button>}
                  {["available", "reserved"].includes(item.status) && <button type="button" className="btn" onClick={() => setAsking("gone")}>Mark as gone</button>}
                  {["available", "in_review"].includes(item.status) && <Link className="btn btn-line" to={`/item/${id}/edit`}>Edit</Link>}
                  {item.status !== "collected" && <button type="button" className="btn btn-danger" onClick={() => setAsking("remove")}>Remove item</button>}
                  {item.status === "available" && <Share title={item.title} />}
                </div>
                <div className="mt-3"><Problem error={renew.error} /></div>
              </>
            ) : (
              <>
                <Ask item={item} reload={reload} />
                <Contact item={item} canSee={status === "in" && me.ready} />
                <div className="mt-5 flex flex-wrap gap-x-6 text-sm text-gray">
                  <Share title={item.title} />
                  {status === "in" && me.ready && <>
                  <button type="button" className="link py-2" onClick={() => setAsking("report")}>Report item</button>
                  <button type="button" className="link py-2" onClick={() => setAsking("block")}>Block {item.giver.name}</button></>}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      <Dialog open={asking === "gone"} onClose={() => setAsking(null)} title="Has it gone?"><Gone item={item} onDone={async () => { setAsking(null); await reload(); refresh(); }} /></Dialog>
      <ReportDialog open={asking === "report"} onClose={() => setAsking(null)} kind="listing" targetId={id} />
      <Confirm open={asking === "remove"} onClose={() => setAsking(null)} title="Remove this item?" action="Remove item" danger
        onConfirm={async () => { await api(`/listings/${id}`, { method: "DELETE" }); navigate("/account"); }}>
        It comes off the board, its photos are deleted and any requests are closed.
      </Confirm>
      <Confirm open={asking === "block"} onClose={() => setAsking(null)} title={`Block ${item.giver.name}?`} action="Block" danger
        onConfirm={async () => { await api(`/blocks/${item.giver.id}`, { method: "POST" }); navigate("/"); }}>
        You won't see each other's items or messages, and any pickup between you is cancelled. They aren't told.
      </Confirm>
    </Page>
  );
}
