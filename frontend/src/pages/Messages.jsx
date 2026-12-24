import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import ReportDialog from "@/components/ReportDialog";
import { Confirm, Dialog, Empty, Loading, Page, Problem, Tag, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { ago, history, localInput, pickupTime, REQUEST_LABEL } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

const label = (r) => (r.i_am === "giver" && r.status === "pending" ? "Asked you" : r.i_am === "giver" && r.status === "collected" ? "Gone" : REQUEST_LABEL[r.status]);
const Thumb = ({ src }) => <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-mist">{src && <img src={src} alt="" className="h-full w-full object-cover" />}</div>;
const Dot = ({ on, children }) => <span className={`h-2.5 w-2.5 shrink-0 ${on ? "bg-navy" : ""}`}>{on && <span className="sr-only">{children}</span>}</span>;

function Chats() {
  const { data, error, reload } = useLoad("/requests", 20000);
  return (
    <>
      {error && <Problem error={error} retry={reload} />}
      {!data && !error && <Loading />}
      {data && !data.length && <Empty title="No conversations yet"><p>Message someone about their item, or give something away, and it starts here.</p><Link to="/" className="btn mt-5">Look around</Link></Empty>}
      <ul className="divide-y divide-line border-y border-line empty:hidden">
        {data?.map((r) => (
          <li key={r.id}>
            <Link to={`/messages/${r.id}`} className="flex items-center gap-4 py-4 hover:bg-mist">
              <Thumb src={r.listing?.photo} />
              <span className="min-w-0 flex-1">
                <span className={`block truncate ${r.unread ? "font-semibold" : ""}`}>{r.person?.name}</span>
                <span className="block truncate text-sm text-gray">{r.listing?.title || "Removed item"}, {ago(r.updated_at)}</span>
              </span>
              <Dot on={r.unread}>Unread</Dot>
              <Tag strong={r.status === "accepted"}>{label(r)}</Tag>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function News() {
  const { refresh } = useSession();
  const { data, error, reload } = useLoad("/updates");
  useEffect(() => { if (data) refresh(); }, [data, refresh]);
  // Anything about a conversation is already in the other list.
  const rows = data?.filter((u) => !u.path.startsWith("/messages/"));
  return (
    <>
      <Problem error={error} retry={reload} />
      {!data && !error && <Loading />}
      {rows && !rows.length && <Empty title="Quiet so far"><p>Alerts and news about your items land here. To set an alert, search for something and choose "Tell me when one turns up".</p></Empty>}
      <ul className="divide-y divide-line border-y border-line empty:hidden">
        {rows?.map((u) => (
          <li key={u.id}><Link to={u.path} className="flex items-center gap-3 py-4 hover:bg-mist">
            <Dot on={u.new}>New</Dot>
            <span className="min-w-0"><span className={`block break-words ${u.new ? "font-semibold" : ""}`}>{u.text}</span><span className="text-sm text-gray">{ago(u.created_at)}</span></span>
          </Link></li>
        ))}
      </ul>
    </>
  );
}

export default function Messages() {
  const [params] = useSearchParams();
  const { me } = useSession();
  const news = params.get("show") === "updates";
  const tab = (on) => `inline-flex min-h-[44px] items-center border-b-2 ${on ? "border-navy font-semibold" : "border-transparent text-gray hover:text-ink"}`;
  return (
    <Page narrow>
      <h1 className="text-3xl sm:text-4xl">Inbox</h1>
      <nav aria-label="Inbox" className="mt-5 flex gap-6 border-b border-line">
        <Link to="/messages" replace className={tab(!news)} aria-current={!news ? "page" : undefined}>Messages{me.unread ? ` (${me.unread})` : ""}</Link>
        <Link to="/messages?show=updates" replace className={tab(news)} aria-current={news ? "page" : undefined}>Updates{me.updates ? ` (${me.updates})` : ""}</Link>
      </nav>
      <div className="mt-6">{news ? <News /> : <Chats />}</div>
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
    pending: `You've sent three messages. Give ${who} a chance to reply.`,
    declined: giver ? "You said no to this one." : "The giver said no this time.", withdrawn: "This request was withdrawn.", released: "This pickup fell through, so the item went back up.",
    collected: giver ? `Gone to ${who}. Nice one.` : "It's yours. Enjoy it.", closed: "This one has gone. Good things keep turning up.",
  };
  return (
    <Page narrow>
      <Link to="/messages" className="link inline-block py-2 text-sm">Back to inbox</Link>
      <div className="mt-2 flex items-center gap-4 border-b border-line pb-4">
        <Thumb src={data.listing?.photo} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl">{who}</h1>
          <p className="truncate text-gray">{data.listing ? <Link className="link" to={`/item/${data.listing.id}`}>{data.listing.title}</Link> : "Removed item"}</p>
        </div>
        <Tag strong={data.status === "accepted"}>{label(data)}</Tag>
      </div>

      {data.status === "pending" && (
        <div className="mt-4 rounded-[10px] bg-navy-soft px-4 py-4">
          {giver ? (
            <>
              <p><span className="font-semibold">Happy for {who} to have it?</span> <span className="block text-sm text-gray">{history(data.person)}</span></p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button type="button" className="btn" disabled={act.busy} onClick={() => go("accept")}>Pick {who}</button>
                <button type="button" className="btn btn-line" disabled={act.busy} onClick={() => go("decline")}>No thanks</button>
                <Link className="link py-2 text-sm" to={`/item/${data.listing.id}`}>See everyone who asked</Link>
              </div>
            </>
          ) : <p><span className="font-semibold">{who} picks who gets it.</span> Say when you could collect it. That helps them choose.</p>}
        </div>
      )}
      {data.status === "accepted" && (
        <div className="mt-4 rounded-[10px] bg-navy-soft px-4 py-4">
          {data.pickup ? <p><span className="font-semibold">{pickupTime(data.pickup.at)}</span><span className="block break-words">{data.pickup.where}</span><span className="block text-sm text-gray">{data.pickup.mine ? "You" : who} set this. Not right? Change it or say so below.</span></p>
            : <p><span className="font-semibold">Agree a time and a public place.</span> Meet in the daytime, and don't share your home address.</p>}
          {data.contact && <p className="mt-3 break-words">You can also reach {who} here: <span className="font-semibold">{data.contact}</span></p>}
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" className={`btn ${data.pickup ? "btn-line" : ""}`} onClick={() => setAsking("pickup")}>{data.pickup ? "Change pickup" : "Set a pickup"}</button>
            <button type="button" className={`btn ${data.pickup ? "" : "btn-line"}`} disabled={act.busy} onClick={() => setAsking("collected")}>{giver ? "Mark as gone" : "I have it"}</button>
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
        {data.status === "pending" && !giver && <button type="button" className="link py-2" disabled={act.busy} onClick={() => go("withdraw")}>Withdraw request</button>}
        <button type="button" className="link py-2" onClick={() => setAsking("report")}>Report chat</button>
        {!data.blocked && <button type="button" className="link py-2" onClick={() => setAsking("block")}>Block {who}</button>}
      </div>

      <Dialog open={asking === "pickup"} onClose={() => setAsking(null)} title="Set a pickup">
        <PickupForm data={data} onSave={async (json) => { await api(`/requests/${id}/pickup`, { method: "PUT", json }); setAsking(null); await reload(); }} />
      </Dialog>
      <ReportDialog open={asking === "report"} onClose={() => setAsking(null)} kind="conversation" targetId={id} />
      <Confirm open={asking === "collected"} onClose={() => setAsking(null)} title={giver ? `Does ${who} have it?` : "Do you have it?"} action={giver ? "Yes, it's gone" : "Yes, I have it"} onConfirm={async () => { await api(`/requests/${id}/collected`, { method: "POST" }); await reload(); refresh(); }}>
        It comes off the board and this chat closes. This can't be undone.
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
