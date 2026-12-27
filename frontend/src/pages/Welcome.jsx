import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import PlacePicker from "@/components/PlacePicker";
import { Page, Problem, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { safeNext } from "@/lib/format";
import { usePlace } from "@/lib/place";
import { useSession } from "@/lib/session";

export default function Welcome() {
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const { me, refresh } = useSession();
  const { place: looking } = usePlace();
  const [place, setPlace] = useState(me.place || looking);
  const navigate = useNavigate();
  const act = useAction();
  const [form, setForm] = useState({ name: me.name, allowed: false, rules: false });
  const tick = (k) => (e) => setForm({ ...form, [k]: e.target.checked });
  if (me.ready) return <Navigate to={next} replace />;

  const submit = (e) => {
    e.preventDefault();
    act.run(async () => {
      if (!place) throw new Error("Choose where you are, so we can show things near you.");
      await api("/me", { method: "PATCH", json: { name: form.name, place } });
      await api("/welcome", { method: "POST", json: { allowed: form.allowed, rules: form.rules } });
      await refresh();
      navigate(next);
    });
  };
  return (
    <Page narrow>
      <h1 className="text-3xl sm:text-4xl">{me.returning ? "We've updated our terms" : "Before you start"}</h1>
      {me.returning && <p className="mt-3 text-gray">Trenston is now for people aged 18 and over. Please confirm the two points below to carry on.</p>}
      <form className="mt-8 space-y-6" onSubmit={submit}>
        <div>
          <label className="label" htmlFor="name">Your name</label>
          <input id="name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={60} autoComplete="name" />
          <p className="mt-1.5 text-sm text-gray">Others only see your first name and last initial.</p>
        </div>
        <div>
          <PlacePicker value={place} onChange={setPlace} />
          <p className="mt-1.5 text-sm text-gray">Others only see your city and roughly how far away you are.</p>
        </div>
        <label className="flex gap-3"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" checked={form.allowed} onChange={tick("allowed")} required />
          <span>I'm 18 or older.</span></label>
        <label className="flex gap-3"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" checked={form.rules} onChange={tick("rules")} required />
          <span>I agree to the <Link className="link" to="/terms" target="_blank">terms</Link> and <Link className="link" to="/safety#rules" target="_blank">rules</Link>, and I've read the <Link className="link" to="/privacy" target="_blank">privacy notice</Link>.</span></label>
        <Problem error={act.error} />
        <button className="btn" type="submit" disabled={act.busy}>{act.busy ? "Saving" : "Let me in"}</button>
      </form>
    </Page>
  );
}
