import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { Page, Problem, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function Join() {
  const { code: given = "" } = useParams();
  const { me, refresh } = useSession();
  const navigate = useNavigate();
  const act = useAction();
  const [form, setForm] = useState({ code: given, name: me.name, allowed: false, rules: false });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  if (me.community) return <Navigate to="/browse" replace />;

  const submit = (e) => {
    e.preventDefault();
    act.run(async () => {
      await api("/me", { method: "PATCH", json: { name: form.name } });
      await api("/join", { method: "POST", json: { code: form.code, allowed: form.allowed, rules: form.rules } });
      await refresh();
      navigate("/browse");
    });
  };
  return (
    <Page narrow>
      <h1 className="text-3xl sm:text-4xl">Join your community</h1>
      <p className="mt-3 text-gray">Use the invite code from your school or building.</p>
      <form className="mt-8 space-y-5" onSubmit={submit}>
        <div>
          <label className="label" htmlFor="code">Invite code</label>
          <input id="code" className="input max-w-xs uppercase tracking-widest" value={form.code} onChange={set("code")} required autoComplete="off" autoCapitalize="characters" />
        </div>
        <div>
          <label className="label" htmlFor="name">Your name</label>
          <input id="name" className="input max-w-xs" value={form.name} onChange={set("name")} required maxLength={60} autoComplete="name" />
          <p className="mt-1.5 text-sm text-gray">Others only see your first name and last initial.</p>
        </div>
        <label className="flex gap-3"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" checked={form.allowed} onChange={set("allowed")} required />
          <span>I'm 18 or older, or my parent or guardian has agreed that I can use this.</span></label>
        <label className="flex gap-3"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" checked={form.rules} onChange={set("rules")} required />
          <span>I'll follow the <Link className="link" to="/rules" target="_blank">rules</Link> and <Link className="link" to="/terms" target="_blank">terms</Link>.</span></label>
        <Problem error={act.error} />
        <button className="btn" type="submit" disabled={act.busy}>{act.busy ? "Joining" : "Join"}</button>
      </form>
      {me.is_admin && <p className="mt-10 border-t border-line pt-5 text-gray">You run this site. <Link className="link" to="/admin">Create a community</Link></p>}
    </Page>
  );
}
