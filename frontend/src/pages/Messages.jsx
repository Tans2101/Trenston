import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import ReportDialog from "@/components/ReportDialog";
import { Confirm, Dialog, Empty, Loading, Page, Problem, Tag, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { ago, localInput, pickupTime, REQUEST_LABEL } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

const label = (r) => (r.status === "pending" && r.i_am === "giver" ? "Asked for your item" : REQUEST_LABEL[r.status]);
const Thumb = ({ src }) => <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-mist">{src && <img src={src} alt="" className="h-full w-full object-cover" />}</div>;

export default function Messages() {
  const { data, error, reload } = useLoad("/requests", 20000);
  return (
    <Page narrow>
      <h1 className="text-3xl sm:text-4xl">Messages</h1>
      <div className="mt-7">
        {error && <Problem error={error} retry={reload} />}
        {!data && !error && <Loading />}
        {data && !data.length && <Empty title="No conversations yet"><p>Ask for something you like, or give something away, and it starts here.</p><Link to="/" className="btn mt-5">Look around</Link></Empty>}
        {!!data?.length && (
          <ul className="divide-y divide-line border-y border-line">
            {data.map((r) => (
              <li key={r.id}>
                <Link to={r.status === "pending" && r.i_am === "giver" ? `/item/${r.listing.id}` : `/messages/${r.id}`} className="flex items-center gap-4 py-4 hover:bg-mist">
                  <Thumb src={r.listing?.photo} />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate ${r.unread ? "font-semibold" : ""}`}>{r.listing?.title || "Removed item"}</span>
                    <span className="block truncate text-sm text-gray">{r.person?.name}, {ago(r.updated_at)}</span>
                  </span>
                  {r.unread && <span className="h-2.5 w-2.5 shrink-0 bg-navy"><span className="sr-only">Unread</span></span>}
                  <Tag strong={r.status === "accepted"}>{label(r)}</Tag>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Page>
  );
}

function PickupForm({ data, onSave }) {
  const [at, setAt] = useState(data.pickup ? localInput(data.pickup.at) : "");
  const [where, setWhere] = useState(data.pickup?.where || "");
  const act = useAction();
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); act.run(() => onSave({ at: new Date(at).toISOString(), where })); }}>
      <div><label className="label" htmlFor="at">When?</label><input id="at" type="datetime-local" className="input" value={at} min={localInput(Date.now())} max={localInput(Date.now() + 30 * 86400000)} onChange={(e) => setAt(e.target.value)} required /></div>
      <div><label className="label" htmlFor="where">Where?</label><input id="where" className="input" value={where} onChange={(e) => setWhere(e.target.value)} required minLength={3} maxLength={120} placeholder="Mall entrance, cafe or lobby" />
        <p className="mt-1.5 text-sm text-gray">Choose a busy public place. Don't use a home address.</p></div>
      <Problem error={act.error} />
      <button className="btn" type="submit" disabled={act.busy}>Save pickup</button>
    </form>
  );
}

function Thanks({ data, reload }) {
  const [text, setText] = useState("");
  const act = useAction();
  if (data.thanks) return <blockquote className="mt-5 border-l-4 border-navy pl-4"><p className="whitespace-pre-wrap break-words">{data.thanks}</p><p className="mt-1 text-sm text-gray">{data.i_am === "giver" ? `Thank-you note from ${data.person.name}` : "Your thank-you note"}</p></blockquote>;
  if (data.status !== "collected" || data.i_am === "giver" || data.blocked) return null;
  return (
    <form className="mt-5" onSubmit={(e) => { e.preventDefault(); act.run(async () => { await api(`/requests/${data.id}/thanks`, { method: "POST", json: { message: text } }); await reload(); }); }}>
      <label className="label" htmlFor="thanks">Send {data.person.name} a thank-you note</label>
      <textarea id="thanks" className="input min-h-[76px]" value={text} onChange={(e) => setText(e.target.value)} required minLength={2} maxLength={300} />
      <div className="mt-2"><Problem error={act.error} /></div><button className="btn mt-2" type="submit" disabled={act.busy}>Send thanks</button>
    </form>
  );
}

export function Conversation() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { refresh } = useSession();
  const { data, error, reload } = useLoad(`/requests/${id}`, 5000);
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(null);
  const [noShow, setNoShow] = useState(false);
  const send = useAction();
  const act = useAction();
  const end = useRef(null);
  const total = data?.messages.length;

  useEffect(() => { if (total) { refresh(); if (total > 1) end.current?.scrollIntoView({ block: "nearest" }); } }, [total, refresh]);

  if (!data) return <Page narrow>{error ? <><Problem error={error} retry={reload} /><Link className="link mt-5 inline-block py-2" to="/messages">Back to messages</Link></> : <Loading />}</Page>;
  const giver = data.i_am === "giver";
  const who = data.person.name;
  const go = (action) => act.run(async () => { try { await api(`/requests/${id}/${action}`, { method: "POST" }); } finally { await reload(); refresh(); } });
  const HELP = {
    pending: giver ? `Pick ${who} to open the chat.` : `Waiting for ${who} to choose. If you're picked, the chat opens here.`,
    declined: "The giver chose someone else this time.", withdrawn: "This request was withdrawn.", released: "This pickup fell through, so the item went back up.",
    collected: giver ? "Gone to someone who wanted it. Nice one." : "It's yours. Enjoy it.", closed: "This request is closed.",
  };
  return (
    <Page narrow>
      <Link to="/messages" className="link inline-block py-2 text-sm">All messages</Link>
      <div className="mt-2 flex items-center gap-4 border-b border-line pb-4">
        <Thumb src={data.listing?.photo} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl">{who}</h1>
          <p className="truncate text-gray">{data.listing ? <Link className="link" to={`/item/${data.listing.id}`}>{data.listing.title}</Link> : "Removed item"}</p>
        </div>
        <Tag strong={data.status === "accepted"}>{label(data)}</Tag>
      </div>

      {data.status === "accepted" && (
        <div className="mt-4 rounded-[10px] bg-navy-soft px-4 py-4">
          {data.pickup ? <p><span className="font-semibold">{pickupTime(data.pickup.at)}</span><span className="block break-words">{data.pickup.where}</span><span className="block text-sm text-gray">{data.pickup.mine ? "You" : who} set this. Not right? Change it or say so below.</span></p>
            : <p><span className="font-semibold">Agree a time and a public place.</span> Meet in the daytime, and don't share your home address.</p>}
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" className={`btn ${data.pickup ? "btn-line" : ""}`} onClick={() => setAsking("pickup")}>{data.pickup ? "Change pickup" : "Set a pickup"}</button>
            <button type="button" className={`btn ${data.pickup ? "" : "btn-line"}`} disabled={act.busy} onClick={() => setAsking("collected")}>Mark as collected</button>
            <button type="button" className="btn btn-line" disabled={act.busy} onClick={() => setAsking("release")}>Plans fell through</button>
          </div>
        </div>
      )}
      <ol className="space-y-3 py-6" aria-live="polite" aria-label="Chat">
        {data.messages.map((m) => (
          <li key={m.id} className={`flex ${m.mine ? "justify-end" : ""}`}>
            <div className={`max-w-[80%] rounded-[14px] px-4 py-2.5 ${m.mine ? "bg-navy text-white" : "bg-mist"}`}>
              <span className="sr-only">{m.mine ? "You" : who}: </span>
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
              <p className={`mt-1 text-xs ${m.mine ? "text-[#D5DDEC]" : "text-gray"}`}>{ago(m.created_at)}</p>
            </div>
          </li>
        ))}
      </ol>
      <div ref={end} />
      {data.can_chat ? (
        <form className="flex items-end gap-3" onSubmit={(e) => { e.preventDefault(); send.run(async () => { await api(`/requests/${id}/messages`, { method: "POST", json: { message: text } }); setText(""); await reload(); }); }}>
          <div className="flex-1"><label className="sr-only" htmlFor="text">Message</label>
            <textarea id="text" rows={2} className="input block resize-none" value={text} onChange={(e) => setText(e.target.value)} required maxLength={1000} placeholder={`Message ${who}`}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); e.currentTarget.form.requestSubmit(); } }} /></div>
          <button className="btn" type="submit" disabled={send.busy}>Send</button>
        </form>
      ) : <p className="rounded-[10px] bg-mist px-4 py-3 text-gray">{data.blocked ? "You can't message each other." : HELP[data.status]}</p>}
      <Thanks data={data} reload={reload} />
      <div className="mt-3 space-y-3"><Problem error={send.error} /><Problem error={act.error} /></div>
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-gray">
        {data.status === "pending" && giver && <Link className="btn text-white" to={`/item/${data.listing.id}`}>See everyone who asked</Link>}
        {data.status === "pending" && !giver && <button type="button" className="link py-2" disabled={act.busy} onClick={() => go("withdraw")}>Withdraw request</button>}
        <button type="button" className="link py-2" onClick={() => setAsking("report")}>Report chat</button>
        {!data.blocked && <button type="button" className="link py-2" onClick={() => setAsking("block")}>Block {who}</button>}
      </div>

      <Dialog open={asking === "pickup"} onClose={() => setAsking(null)} title="Set a pickup">
        <PickupForm data={data} onSave={async (json) => { await api(`/requests/${id}/pickup`, { method: "PUT", json }); setAsking(null); await reload(); }} />
      </Dialog>
      <ReportDialog open={asking === "report"} onClose={() => setAsking(null)} kind="conversation" targetId={id} />
      <Confirm open={asking === "collected"} onClose={() => setAsking(null)} title="Has it been handed over?" action="Yes, it's collected" onConfirm={async () => { await api(`/requests/${id}/collected`, { method: "POST" }); await reload(); refresh(); }}>
        This closes the chat and can't be undone.
      </Confirm>
      <Confirm open={asking === "release"} onClose={() => setAsking(null)} title="Cancel this pickup?" action="Cancel pickup" danger onConfirm={async () => { await api(`/requests/${id}/release`, { method: "POST", json: { no_show: noShow } }); await reload(); refresh(); }}>
        <p>The chat closes and the item goes back up for others.</p>
        {data.pickup && new Date(data.pickup.at) < new Date() && <label className="mt-4 flex gap-3 text-ink"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" checked={noShow} onChange={(e) => setNoShow(e.target.checked)} /><span>{who} didn't turn up. Future givers will see one missed pickup.</span></label>}
      </Confirm>
      <Confirm open={asking === "block"} onClose={() => setAsking(null)} title={`Block ${who}?`} action="Block" danger onConfirm={async () => { await api(`/blocks/${data.person.id}`, { method: "POST" }); navigate("/messages"); }}>
        You won't see each other's items or messages, and any pickup between you is cancelled. They aren't told.
      </Confirm>
    </Page>
  );
}
