import { useState } from "react";
import { Link } from "react-router-dom";
import { Dialog, Problem, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { useLoad } from "@/lib/useLoad";

export default function ReportDialog({ open, onClose, kind, targetId }) {
  const { data } = useLoad(open ? "/options" : null);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [sent, setSent] = useState(false);
  const act = useAction();
  const close = () => { setSent(false); setReason(""); setDetails(""); act.clear(); onClose(); };
  return (
    <Dialog open={open} onClose={close} title={sent ? "Thanks, we'll look at it" : kind === "conversation" ? "Report this chat" : "Report this post"}>
      {sent ? <><p className="text-gray">The other person isn't told who reported them.</p><button type="button" className="btn mt-5" onClick={close}>Close</button></> : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); act.run(async () => { await api("/reports", { method: "POST", json: { kind, target_id: targetId, reason, details } }); setSent(true); }); }}>
          {kind === "conversation" && <p className="text-gray">The people who run this site will be able to read this chat.</p>}
          <div><label className="label" htmlFor="reason">What's wrong?</label>
            <select id="reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} required>
              <option value="" disabled>Choose one</option>{data?.report_reasons.map((r) => <option key={r}>{r}</option>)}
            </select></div>
          <div><label className="label" htmlFor="details">Details <span className="font-normal text-gray">(optional)</span></label>
            <textarea id="details" className="input min-h-[90px]" maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} /></div>
          <p className="text-sm text-gray">Need help right now? <Link className="link" to="/safety#help-now" target="_blank">See who to call</Link></p>
          <Problem error={act.error} />
          <div className="flex gap-3"><button className="btn" type="submit" disabled={act.busy}>Send report</button><button type="button" className="btn btn-line" onClick={close}>Cancel</button></div>
        </form>
      )}
    </Dialog>
  );
}
