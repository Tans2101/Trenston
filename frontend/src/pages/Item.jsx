import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import ReportDialog from "@/components/ReportDialog";
import { Confirm, Loading, Page, Problem, Tag, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { ago, count, distance, ITEM_LABEL, REQUEST_LABEL } from "@/lib/format";
import { usePlace } from "@/lib/place";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

const given = (p) => (p.given ? `${count(p.given, "item")} given away` : "New here");
/** What a giver sees when choosing, so things can be shared fairly. */
const history = (p) => [`Given ${p.given}`, `received ${p.received}`, p.missed && count(p.missed, "missed pickup")].filter(Boolean).join(", ");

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
    return <div className="rounded-[10px] border border-line p-5"><p className="font-semibold">Could you use this?</p><p className="mt-1 text-gray">{status === "in" ? "Finish setting up your account" : "Sign in"} and tell {item.giver.name} what you'd do with it.</p><Link className="btn mt-4" to={status === "in" ? `/welcome?next=${next}` : `/sign-up?next=${next}`}>Ask for it</Link></div>;
  }
  if (mine && mine.status !== "withdrawn") {
    return (
      <div className="rounded-[10px] border border-navy p-5">
        <p className="font-semibold">{mine.status === "accepted" ? "You've been picked" : REQUEST_LABEL[mine.status]}</p>
        <p className="mt-1 text-gray">{mine.status === "pending" ? "Your message is with the giver. You'll hear from us if they pick you." : mine.status === "accepted" ? "Agree a time to meet in the chat." : "Good things keep turning up. Have another look."}</p>
        <Link to={`/messages/${mine.id}`} className="btn mt-4">{mine.status === "accepted" ? "Open chat" : "See your request"}</Link>
      </div>
    );
  }
  if (item.status !== "available") return <p className="rounded-[10px] border border-line p-5 text-gray">Someone got here first. If their plans fall through, it goes back up.</p>;
  return (
    <form className="rounded-[10px] border border-line p-5" onSubmit={(e) => { e.preventDefault(); act.run(async () => { await api(`/listings/${item.id}/requests`, { method: "POST", json: { message } }); await reload(); }); }}>
      <label className="label" htmlFor="message">Tell {item.giver.name} why you'd like it</label>
      <textarea id="message" className="input min-h-[96px]" value={message} onChange={(e) => setMessage(e.target.value)} required maxLength={1000} placeholder="What you'd use it for, and when you could pick it up" />
      <div className="mt-3"><Problem error={act.error} /></div>
      <button className="btn mt-3" type="submit" disabled={act.busy}>{act.busy ? "Sending" : "Ask for it"}</button>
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
      {!item.requests.length && <p className="mt-2 text-gray">Nobody yet. You'll hear from us when someone does.</p>}
      <ul className="mt-3 divide-y divide-line border-y border-line empty:hidden">
        {waiting.map((r) => (
          <li key={r.id} className="py-4">
            <p className="font-semibold">{r.person.name} <span className="font-normal text-gray">asked {ago(r.created_at)}</span></p>
            <p className="text-sm text-gray">{history(r.person)}</p>
            <p className="mt-1 whitespace-pre-wrap break-words">{r.message}</p>
            {item.status === "available" && (
              <div className="mt-3 flex flex-wrap gap-3">
                <button type="button" className="btn" disabled={act.busy} onClick={() => go(r.id, "accept")}>Pick {r.person.name}</button>
                <button type="button" className="btn btn-line" disabled={act.busy} onClick={() => go(r.id, "decline")}>Decline</button>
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

export default function Item() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { status, me } = useSession();
  const { query: at } = usePlace();
  const { data: item, error, reload } = useLoad(`/listings/${id}?${new URLSearchParams(at)}`, 30000);
  const [shown, setShown] = useState(0);
  const [asking, setAsking] = useState(null);
  const renew = useAction();
  if (!item) return <Page>{error ? <><Problem error={error} /><Link className="link mt-5 inline-block py-2" to="/">Look around</Link></> : <Loading />}</Page>;
  if (error?.status === 404) return <Page><Problem error={error} /><Link className="link mt-5 inline-block py-2" to="/">Look around</Link></Page>;
  const expired = new Date(item.expires_at) < new Date();
  return (
    <Page>
      <div className="grid gap-8 lg:grid-cols-[1.25fr_1fr] lg:gap-12">
        <div>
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
        <div>
          {(item.status !== "available" || expired) && <Tag strong>{expired && item.status === "available" ? "Expired" : ITEM_LABEL[item.status]}</Tag>}
          <h1 className="display mt-2 break-words text-4xl leading-[1.08]">{item.title}</h1>
          <p className="mt-2 text-xl font-semibold text-navy">Free</p>
          {item.description && <p className="mt-4 whitespace-pre-wrap break-words leading-relaxed">{item.description}</p>}
          <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-y border-line py-4 text-[0.9375rem]">
            <dt className="text-gray">Condition</dt><dd>{item.condition}</dd>
            <dt className="text-gray">Category</dt><dd>{item.category}</dd>
            <dt className="text-gray">Where</dt><dd>{item.area}{item.km && !item.mine ? `, ${distance(item).toLowerCase()}` : ""}</dd>
            <dt className="text-gray">Giver</dt><dd>{item.mine ? "You" : `${item.giver.name}, ${given(item.giver).toLowerCase()}`}</dd>
            <dt className="text-gray">Posted</dt><dd>{ago(item.created_at)}</dd>
          </dl>
          <div className="mt-6">
            {item.mine ? (
              <>
                {item.status === "in_review" && <p className="mb-6 border-l-4 border-navy bg-navy-soft px-4 py-3">Someone is checking this item before others can see it. It may contain something that isn't allowed.</p>}
                <Requests item={item} reload={reload} />
                <div className="mt-6 flex flex-wrap gap-3">
                  {expired && item.status === "available" && <button type="button" className="btn" disabled={renew.busy} onClick={() => renew.run(async () => { await api(`/listings/${id}/renew`, { method: "POST" }); await reload(); })}>Put it back up</button>}
                  {["available", "in_review"].includes(item.status) && <Link className="btn btn-line" to={`/item/${id}/edit`}>Edit</Link>}
                  {item.status !== "collected" && <button type="button" className="btn btn-danger" onClick={() => setAsking("remove")}>Remove item</button>}
                  {item.status === "available" && <Share title={item.title} />}
                </div>
                <div className="mt-3"><Problem error={renew.error} /></div>
              </>
            ) : (
              <>
                <Ask item={item} reload={reload} />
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
