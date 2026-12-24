import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import Avatar from "@/components/Avatar";
import ReportDialog from "@/components/ReportDialog";
import { Confirm, Dialog, Loading, Problem, Tag, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { ago, clock, dayName, history, localInput, pickupTime, REQUEST_LABEL } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

const label = (r) => (r.i_am === "giver" && r.status === "pending" ? "Asked you" : r.i_am === "giver" && r.status === "collected" ? "Gone" : REQUEST_LABEL[r.status]);
const small = "min-h-[40px] px-3.5 py-1.5 text-sm";
const TABS = [["", "All"], ["giving", "Giving"], ["getting", "Getting"], ["updates", "Updates"]];

const Nothing = ({ title, children }) => <div className="px-5 py-12"><h2 className="text-xl">{title}</h2><div className="mt-2 text-gray">{children}</div></div>;

function Chats({ rows, error, reload, open, show }) {
  if (!rows) return <div className="px-5">{error ? <Problem error={error} retry={reload} /> : <Loading />}</div>;
  const seen = rows.filter((r) => !show || (show === "giving") === (r.i_am === "giver"));
  if (!seen.length) {
    return show === "giving" ? <Nothing title="Nobody's asked yet"><p>When someone messages you about an item, it shows up here.</p><Link to="/give" className="btn mt-5">Give something away</Link></Nothing>
      : <Nothing title="No conversations yet"><p>Message someone about their item and it starts here.</p><Link to="/" className="btn mt-5">See what's free</Link></Nothing>;
  }
  return (
    <ul>
      {seen.map((r) => (
        <li key={r.id} className="border-b border-line">
          <Link to={`/messages/${r.id}${show ? `?show=${show}` : ""}`} aria-current={r.id === open ? "page" : undefined}
            className={`flex gap-3.5 border-l-[3px] py-3.5 pl-4 pr-4 ${r.id === open ? "border-navy bg-navy-soft" : "border-transparent hover:bg-mist"}`}>
            <span className="relative shrink-0"><Avatar name={r.person?.name} />{r.listing?.photo && <img src={r.listing.photo} alt="" className="absolute -bottom-1 -right-1 h-6 w-6 rounded-md border-2 border-white object-cover" />}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3"><span className={`truncate ${r.unread ? "font-semibold" : "font-medium"}`}>{r.person?.name}</span><span className="shrink-0 text-xs text-gray">{ago(r.updated_at)}</span></span>
              <span className="block truncate text-sm text-gray">{r.listing?.title || "Removed item"}, {label(r).toLowerCase()}</span>
              <span className="mt-0.5 flex items-center gap-2"><span className={`min-w-0 flex-1 truncate text-sm ${r.unread ? "font-semibold" : "text-gray"}`}>{r.last && `${r.last.mine ? "You: " : ""}${r.last.body}`}</span>
                {r.unread && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-navy"><span className="sr-only">Unread</span></span>}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function News() {
  const { refresh } = useSession();
  const { data, error, reload } = useLoad("/updates");
  useEffect(() => { if (data) refresh(); }, [data, refresh]);
  // Anything about a conversation is already in the other lists.
  const rows = data?.filter((u) => !u.path.startsWith("/messages/"));
  if (!rows) return <div className="px-5">{error ? <Problem error={error} retry={reload} /> : <Loading />}</div>;
  if (!rows.length) return <Nothing title="Quiet so far"><p>Alerts and news about your items land here. To set an alert, search for something and choose "Tell me when one turns up".</p></Nothing>;
  return (
    <ul>
      {rows.map((u) => (
        <li key={u.id} className="border-b border-line"><Link to={u.path} className="flex items-start gap-3 px-5 py-4 hover:bg-mist">
          <span className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ${u.new ? "bg-navy" : ""}`}>{u.new && <span className="sr-only">New</span>}</span>
          <span className="min-w-0"><span className={`block break-words ${u.new ? "font-semibold" : ""}`}>{u.text}</span><span className="text-sm text-gray">{ago(u.created_at)}</span></span>
        </Link></li>
      ))}
    </ul>
  );
}

function PickupForm({ data, onSave }) {
  const [at, setAt] = useState(data.pickup ? localInput(data.pickup.at) : "");
  const [where, setWhere] = useState(data.pickup?.where || "");
  const act = useAction();
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); act.run(() => onSave({ at: new Date(at).toISOString(), where })); }}>
      <div><label className="label" htmlFor="at">When?</label><input id="at" type="datetime-local" className="input" value={at} min={localInput(Date.now())} max={localInput(Date.now() + 30 * 86400000)} onChange={(e) => setAt(e.target.value)} required /></div>
      <div><label className="label" htmlFor="where">Where?</label><input id="where" className="input" value={where} onChange={(e) => setWhere(e.target.value)} required minLength={3} maxLength={120} placeholder="Mall entrance, cafe or lobby" /></div>
      <Problem error={act.error} />
      <button className="btn" type="submit" disabled={act.busy}>Save pickup</button>
    </form>
  );
}

function Thanks({ data, reload }) {
  const [text, setText] = useState("");
  const act = useAction();
  return (
    <form className="mt-3" onSubmit={(e) => { e.preventDefault(); act.run(async () => { await api(`/requests/${data.id}/thanks`, { method: "POST", json: { message: text } }); await reload(); }); }}>
      <label className="label" htmlFor="thanks">Send {data.person.name} a thank-you note</label>
      <div className="flex gap-3"><input id="thanks" className="input" value={text} onChange={(e) => setText(e.target.value)} required minLength={2} maxLength={300} /><button className="btn shrink-0" type="submit" disabled={act.busy}>Send thanks</button></div>
      <Problem error={act.error} />
    </form>
  );
}

/** Where things stand, and the one or two things to do next. */
function Standing({ data, giver, who, act, go, setAsking }) {
  if (data.status === "pending") {
    return giver ? (
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p><span className="font-semibold">Happy for {who} to have it?</span><span className="block text-sm text-gray">{history(data.person)}</span></p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`btn ${small}`} disabled={act.busy} onClick={() => go("accept")}>Pick {who}</button>
          <button type="button" className={`btn btn-line ${small}`} disabled={act.busy} onClick={() => go("decline")}>No thanks</button>
        </div>
      </div>
    ) : <p className="text-[0.9375rem]"><span className="font-semibold">{who} picks who gets it.</span> Say when you could collect it. That helps them choose.</p>;
  }
  if (data.status !== "accepted") return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {data.pickup ? <p><span className="font-semibold">{pickupTime(data.pickup.at)}</span><span className="block break-words">{data.pickup.where}</span></p> : <p className="font-semibold">When and where works for you both?</p>}
        {data.contact && <p className="mt-1 break-words text-sm">You can also reach {who} here: <span className="font-semibold">{data.contact}</span></p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`btn ${small} ${data.pickup ? "btn-line" : ""}`} onClick={() => setAsking("pickup")}>{data.pickup ? "Change pickup" : "Set a pickup"}</button>
        <button type="button" className={`btn ${small} ${data.pickup ? "" : "btn-line"}`} disabled={act.busy} onClick={() => setAsking("collected")}>{giver ? "Mark as gone" : "I have it"}</button>
      </div>
    </div>
  );
}

function Bubbles({ data, who }) {
  return data.messages.map((m, i) => {
    const [before, after] = [data.messages[i - 1], data.messages[i + 1]];
    const newDay = !before || dayName(before.created_at) !== dayName(m.created_at);
    const near = (x) => x && x.mine === m.mine && Math.abs(new Date(x.created_at) - new Date(m.created_at)) < 5 * 60000 && dayName(x.created_at) === dayName(m.created_at);
    return (
      <Fragment key={m.id}>
        {newDay && <li className="py-3 text-center text-xs font-medium text-gray">{dayName(m.created_at)}</li>}
        <li className={`flex flex-col ${m.mine ? "items-end" : "items-start"} ${near(before) && !newDay ? "mt-1" : "mt-3"}`}>
          <span className="sr-only">{m.mine ? "You" : who}: </span>
          <p className={`max-w-[82%] whitespace-pre-wrap break-words rounded-[16px] px-4 py-2.5 sm:max-w-[70%] ${m.mine ? "bg-navy text-white" : "bg-mist"}`}>{m.body}</p>
          {!near(after) && <span className="mt-1 px-1 text-xs text-gray">{clock(m.created_at)}</span>}
        </li>
      </Fragment>
    );
  });
}

/** Starting points for the messages people send most. They fill the box, so nothing is sent by accident. */
const QUICK = {
  giver_pending: ["Yes, it's still here.", "When could you come?"],
  requester_pending: ["I can pick it up on ", "Could you tell me the size?"],
  giver_accepted: ["See you there.", "I'm running late, sorry."],
  requester_accepted: ["On my way.", "I'm here."],
};

function Conversation({ id, back, reloadList }) {
  const navigate = useNavigate();
  const { refresh } = useSession();
  const { data, error, reload } = useLoad(`/requests/${id}`, 5000);
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(null);
  const [noShow, setNoShow] = useState(false);
  const send = useAction();
  const act = useAction();
  const list = useRef(null);
  const box = useRef(null);
  const menu = useRef(null);
  const total = data?.messages.length;

  useEffect(() => { if (total) { refresh(); reloadList(); } }, [total, refresh]); // eslint-disable-line react-hooks/exhaustive-deps
  // Newest message in view, as in any chat.
  useLayoutEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [total, data?.status]);

  const Back = () => <Link to={back} className="-ml-2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-2xl leading-none lg:hidden" aria-label="Back to inbox">‹</Link>;
  if (!data) return <div className="flex-1 px-5 py-6">{error ? <><Problem error={error} retry={reload} /><Link className="link mt-5 inline-block py-2" to="/messages">Back to inbox</Link></> : <Loading />}</div>;
  const giver = data.i_am === "giver";
  const who = data.person.name;
  const go = (action) => act.run(async () => { try { await api(`/requests/${id}/${action}`, { method: "POST" }); } finally { await reload(); refresh(); reloadList(); } });
  const pick = (what) => { if (menu.current) menu.current.open = false; if (typeof what === "function") what(); else setAsking(what); };
  const HELP = {
    pending: `You've sent three messages. Give ${who} a chance to reply.`,
    declined: giver ? "You said no to this one." : "The giver said no this time.", withdrawn: "This request was withdrawn.", released: "This pickup fell through, so the item went back up.",
    collected: giver ? `Gone to ${who}. Nice one.` : "It's yours. Enjoy it.", closed: "This one has gone. Good things keep turning up.",
  };
  const standing = ["pending", "accepted"].includes(data.status) && !data.blocked;
  const option = "block w-full px-4 py-3 text-left hover:bg-mist";
  return (
    <section aria-label={`Chat with ${who}`} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-5">
        <Back />
        <Avatar name={who} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg leading-tight"><Link className="hover:underline hover:underline-offset-4" to={`/person/${data.person.id}`}>{who}</Link></h1>
          <p className="truncate text-sm text-gray">{data.listing ? <Link className="link" to={`/item/${data.listing.id}`}>{data.listing.title}</Link> : "Removed item"}</p>
        </div>
        <Tag strong={data.status === "accepted"}>{label(data)}</Tag>
        <details ref={menu} className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
          <summary aria-label="More options" className="flex h-11 w-9 cursor-pointer list-none items-center justify-center rounded-lg text-xl leading-none hover:bg-mist [&::-webkit-details-marker]:hidden">⋮</summary>
          <div className="absolute right-0 top-12 z-10 w-60 overflow-hidden rounded-[10px] border border-line bg-white py-1 shadow-[0_8px_24px_rgb(10_10_10/0.12)]">
            {data.listing && giver && data.status === "pending" && <Link className={option} to={`/item/${data.listing.id}`}>See everyone who asked</Link>}
            {data.status === "accepted" && <button type="button" className={option} onClick={() => pick("release")}>Plans fell through</button>}
            {data.status === "pending" && !giver && <button type="button" className={option} disabled={act.busy} onClick={() => pick(() => go("withdraw"))}>Withdraw request</button>}
            <Link className={option} to="/safety">Safety</Link>
            <button type="button" className={option} onClick={() => pick("report")}>Report chat</button>
            {!data.blocked && <button type="button" className={`${option} text-danger`} onClick={() => pick("block")}>Block {who}</button>}
          </div>
        </details>
      </header>
      {standing && <div className="border-b border-line bg-navy-soft px-4 py-3 sm:px-5"><Standing {...{ data, giver, who, act, go, setAsking }} /></div>}
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 sm:px-5" tabIndex={0} role="region" aria-label="Messages">
        <ol aria-live="polite" aria-label="Chat"><Bubbles data={data} who={who} /></ol>
      </div>
      <div className="border-t border-line px-4 py-3 sm:px-5">
        <Problem error={act.error} />
        {data.can_chat ? (
          <>
            {!text && (
              <div className="-mx-4 mb-2.5 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
                {QUICK[`${giver ? "giver" : "requester"}_${data.status}`]?.map((q) => <button key={q} type="button" className="min-h-[36px] shrink-0 rounded-full border border-line px-3.5 text-sm hover:border-ink" onClick={() => { setText(q); box.current?.focus(); }}>{q.trim()}</button>)}
              </div>
            )}
            <form className="flex items-end gap-2.5" onSubmit={(e) => { e.preventDefault(); send.run(async () => { await api(`/requests/${id}/messages`, { method: "POST", json: { message: text } }); setText((now) => (now === text ? "" : now)); await reload(); }); }}>
              <div className="flex-1"><label className="sr-only" htmlFor="text">Message</label>
                <textarea ref={box} id="text" rows={Math.min(5, Math.max(1, text.split("\n").length, Math.ceil(text.length / 48)))} className="input block resize-none" value={text} onChange={(e) => setText(e.target.value)} required maxLength={1000} placeholder={`Message ${who}`}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); e.currentTarget.form.requestSubmit(); } }} /></div>
              <button className="btn" type="submit" disabled={send.busy}>Send</button>
            </form>
            <Problem error={send.error} />
          </>
        ) : (
          <>
            <p className="text-gray">{data.blocked ? "You can't message each other." : HELP[data.status]}</p>
            {data.thanks && <blockquote className="mt-3 border-l-4 border-navy pl-4"><p className="whitespace-pre-wrap break-words">{data.thanks}</p><p className="mt-1 text-sm text-gray">{giver ? `Thank-you note from ${who}` : "Your thank-you note"}</p></blockquote>}
            {!data.thanks && data.status === "collected" && !giver && !data.blocked && <Thanks data={data} reload={reload} />}
          </>
        )}
      </div>
      <Dialog open={asking === "pickup"} onClose={() => setAsking(null)} title="Set a pickup">
        <PickupForm data={data} onSave={async (json) => { await api(`/requests/${id}/pickup`, { method: "PUT", json }); setAsking(null); await reload(); reloadList(); }} />
      </Dialog>
      <ReportDialog open={asking === "report"} onClose={() => setAsking(null)} kind="conversation" targetId={id} />
      <Confirm open={asking === "collected"} onClose={() => setAsking(null)} title={giver ? `Does ${who} have it?` : "Do you have it?"} action={giver ? "Yes, it's gone" : "Yes, I have it"} onConfirm={async () => { await api(`/requests/${id}/collected`, { method: "POST" }); await reload(); refresh(); reloadList(); }}>
        It comes off the board and this chat closes. This can't be undone.
      </Confirm>
      <Confirm open={asking === "release"} onClose={() => setAsking(null)} title="Cancel this pickup?" action="Cancel pickup" danger onConfirm={async () => { await api(`/requests/${id}/release`, { method: "POST", json: { no_show: noShow } }); await reload(); refresh(); reloadList(); }}>
        <p>The chat closes and the item goes back up for others.</p>
        {data.pickup && new Date(data.pickup.at) < new Date() && <label className="mt-4 flex gap-3 text-ink"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" checked={noShow} onChange={(e) => setNoShow(e.target.checked)} /><span>{who} didn't turn up. Future givers will see one missed pickup.</span></label>}
      </Confirm>
      <Confirm open={asking === "block"} onClose={() => setAsking(null)} title={`Block ${who}?`} action="Block" danger onConfirm={async () => { await api(`/blocks/${data.person.id}`, { method: "POST" }); reloadList(); navigate("/messages"); }}>
        You won't see each other's items or messages, and any pickup between you is cancelled. They aren't told.
      </Confirm>
    </section>
  );
}

export default function Messages() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { me } = useSession();
  const show = params.get("show") || "";
  const { data: rows, error, reload } = useLoad("/requests", 10000);
  const to = (key) => `/messages${key ? `?show=${key}` : ""}`;
  return (
    <div className="mx-auto flex h-[calc(100dvh-4.5rem-1px-3.5rem-env(safe-area-inset-bottom))] min-h-[26rem] max-w-7xl border-line sm:h-[calc(100dvh-4.5rem-1px)] xl:border-x">
      <aside aria-label="Inbox" className={`${id ? "hidden lg:flex" : "flex"} min-h-0 w-full flex-col lg:w-[24rem] lg:shrink-0 lg:border-r lg:border-line`}>
        <div className="px-4 pt-5 sm:px-5">
          {id ? <p className="text-2xl font-semibold tracking-[-0.028em]">Inbox</p> : <h1 className="text-2xl">Inbox</h1>}
          <nav aria-label="Filter" className="-mx-1 mt-3 flex gap-5 border-b border-line px-1">
            {TABS.map(([key, name]) => <Link key={key} to={to(key)} replace={!id} aria-current={show === key ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center whitespace-nowrap border-b-2 text-[0.9375rem] ${show === key ? "border-navy font-semibold" : "border-transparent text-gray hover:text-ink"}`}>{name}{key === "updates" && me.updates ? ` (${me.updates})` : ""}</Link>)}
          </nav>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto" tabIndex={0} role="region" aria-label="Conversations">{show === "updates" ? <News /> : <Chats rows={rows} error={error} reload={reload} open={id} show={show} />}</div>
      </aside>
      {id ? <Conversation key={id} id={id} back={to(show)} reloadList={reload} />
        : <div className="hidden flex-1 items-center justify-center p-10 text-center text-gray lg:flex"><p>Choose a conversation to read it here.</p></div>}
    </div>
  );
}
