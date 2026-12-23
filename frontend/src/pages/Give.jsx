import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Loading, Page, Problem, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { shrink } from "@/lib/photo";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

const BLANK = { title: "", description: "", category: "", condition: "", pickup_spot: "" };

export default function Give() {
  const { id } = useParams();
  const { me } = useSession();
  const navigate = useNavigate();
  const { data: options, error: optionsError, reload } = useLoad("/options");
  const { data: item, error: itemError } = useLoad(id ? `/listings/${id}` : null);
  const [form, setForm] = useState(BLANK);
  const [pics, setPics] = useState([]);
  const pick = useRef(null);
  const add = useAction();
  const save = useAction();
  const spots = me.community.pickup_spots;

  useEffect(() => { if (item) setForm(Object.fromEntries(Object.keys(BLANK).map((k) => [k, item[k]]))); }, [item]);
  const latest = useRef(pics);
  latest.current = pics;
  useEffect(() => () => latest.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const addPhotos = (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    add.run(async () => {
      const room = options.max_photos - pics.length;
      const ready = await Promise.all(files.slice(0, room).map(async (f) => {
        const blob = await shrink(f);
        return { blob, url: URL.createObjectURL(blob) };
      }));
      setPics((p) => [...p, ...ready]);
      if (files.length > room) throw new Error(`You can add up to ${options.max_photos} photos.`);
    });
  };
  const submit = (e) => {
    e.preventDefault();
    save.run(async () => {
      if (id) {
        await api(`/listings/${id}`, { method: "PUT", json: form });
        navigate(`/item/${id}`);
        return;
      }
      if (!pics.length) throw new Error("Add at least one photo, so people can see what it is.");
      const body = new FormData();
      Object.entries(form).forEach(([k, v]) => body.append(k, v));
      pics.forEach((p, i) => body.append("files", p.blob, `photo-${i + 1}.jpg`));
      const made = await api("/listings", { method: "POST", form: body });
      navigate(`/item/${made.id}`);
    });
  };

  if (optionsError || itemError) return <Page narrow><Problem error={optionsError || itemError} retry={reload} /></Page>;
  if (!options || (id && !item)) return <Page narrow><Loading /></Page>;
  if (id && !item.mine) return <Page narrow><Problem error="Only the giver can edit this item." /></Page>;

  const Choice = ({ k, label, list }) => (
    <div>
      <label className="label" htmlFor={k}>{label}</label>
      <select id={k} className="input" value={form[k]} onChange={set(k)} required>
        <option value="" disabled>Choose one</option>
        {list.map((x) => <option key={x}>{x}</option>)}
      </select>
    </div>
  );
  return (
    <Page narrow>
      <h1 className="text-3xl sm:text-4xl">{id ? "Edit your item" : "Give something"}</h1>
      <p className="mt-3 text-gray">Clean, working and safe things only. <Link className="link" to="/rules">What you can't give</Link></p>
      <form className="mt-8 space-y-6" onSubmit={submit}>
        {!id && (
          <fieldset>
            <legend className="label">Photos (up to {options.max_photos})</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {pics.map((p, i) => (
                <div key={p.url} className="relative aspect-square bg-mist">
                  <img src={p.url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                  <button type="button" className="absolute inset-x-0 bottom-0 min-h-[40px] bg-white/95 text-sm font-medium" aria-label={`Remove photo ${i + 1}`}
                    onClick={() => { URL.revokeObjectURL(p.url); setPics(pics.filter((x) => x !== p)); }}>Remove</button>
                </div>
              ))}
              {pics.length < options.max_photos && (
                <button type="button" className="aspect-square border-2 border-dashed border-[#8A8A86] p-3 text-[0.9375rem] font-medium hover:border-navy hover:bg-navy-soft"
                  disabled={add.busy} onClick={() => pick.current.click()}>{add.busy ? "Preparing" : pics.length ? "Add another" : "Add photo"}</button>
              )}
            </div>
            <input ref={pick} type="file" accept="image/*" multiple hidden onChange={addPhotos} data-testid="photos" />
            <div className="mt-3"><Problem error={add.error} /></div>
          </fieldset>
        )}
        <div>
          <label className="label" htmlFor="title">What is it?</label>
          <input id="title" className="input" value={form.title} onChange={set("title")} required minLength={3} maxLength={80} placeholder="Desk lamp" />
        </div>
        <div>
          <label className="label" htmlFor="description">Anything to know? <span className="font-normal text-gray">(optional)</span></label>
          <textarea id="description" className="input min-h-[110px]" value={form.description} onChange={set("description")} maxLength={1000} placeholder="Size, age, marks or missing parts" />
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          {Choice({ k: "category", label: "Category", list: options.categories })}
          {Choice({ k: "condition", label: "Condition", list: options.conditions })}
        </div>
        {Choice({ k: "pickup_spot", label: "Pickup spot", list: spots })}
        <Problem error={save.error} />
        <button className="btn" type="submit" disabled={save.busy || add.busy}>{save.busy ? "Saving" : id ? "Save changes" : "Post it"}</button>
      </form>
    </Page>
  );
}
