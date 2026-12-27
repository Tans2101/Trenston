import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import PlacePicker from "@/components/PlacePicker";
import { Loading, Page, Problem, useAction } from "@/components/ui";
import { api } from "@/lib/api";
import { shrink } from "@/lib/photo";
import { usePlace } from "@/lib/place";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

const BLANK = { title: "", description: "", category: "", condition: "", contact: "", contact_for: "picked", donate: false };

export default function Give() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const wantedId = params.get("wanted") || "";
  const { me } = useSession();
  const { place: looking } = usePlace();
  const navigate = useNavigate();
  const { data: options, error: optionsError, reload } = useLoad("/options");
  const { data: item, error: itemError } = useLoad(id ? `/listings/${id}` : null, 0, false);
  const { data: wanted } = useLoad(!id && wantedId ? `/wanted/${wantedId}` : null);
  const [form, setForm] = useState(BLANK);
  const [pics, setPics] = useState([]);
  const [place, setPlace] = useState(me.place || looking);
  const [help, setHelp] = useState("");
  const pick = useRef(null);
  const add = useAction();
  const save = useAction();

  useEffect(() => { if (item) setForm(Object.fromEntries(Object.keys(BLANK).map((k) => [k, item[k] || BLANK[k]]))); }, [item]);
  const latest = useRef(pics);
  latest.current = pics;
  useEffect(() => () => latest.current.forEach((p) => URL.revokeObjectURL(p.url)), []);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  /** Fill in only what the person hasn't typed yet, and never block them. */
  const draft = async (blob) => {
    setHelp("Filling in the details from your photo");
    try {
      const body = new FormData();
      body.append("file", blob, "photo.jpg");
      const { draft: d, allowed } = await api("/listings/draft", { method: "POST", form: body });
      if (d) setForm((f) => Object.fromEntries(Object.keys(BLANK).map((k) => [k, f[k] || d[k] || BLANK[k]])));
      setHelp(!allowed ? "This may be something you can't give here. Check the rules first." : d ? "We filled in what we could see. Check it before you post." : "");
    } catch { setHelp(""); }
  };
  const addPhotos = (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    add.run(async () => {
      const room = options.max_photos - pics.length;
      const tried = await Promise.allSettled(files.slice(0, room).map(async (f) => { const blob = await shrink(f); return { blob, url: URL.createObjectURL(blob) }; }));
      const ready = tried.filter((t) => t.status === "fulfilled").map((t) => t.value);
      const first = !pics.length;
      setPics((p) => [...p, ...ready]);
      if (first && ready.length && options.photo_help) draft(ready[0].blob);
      const failed = tried.find((t) => t.status === "rejected");
      if (failed) throw ready.length ? new Error("One of those files isn't a photo we can read, so we left it out. Use a JPG or PNG.") : failed.reason;
      if (files.length > room) throw new Error(`You can add up to ${options.max_photos} photos.`);
    });
  };
  const submit = (e) => {
    e.preventDefault();
    save.run(async () => {
      if (id) { await api(`/listings/${id}`, { method: "PUT", json: form }); navigate(`/item/${id}`); return; }
      if (!pics.length) throw new Error("Add a photo. Nobody asks for a thing they can't see.");
      const body = new FormData();
      Object.entries({ ...form, lat: place.lat, lng: place.lng, area: place.name, wanted_id: wantedId }).forEach(([k, v]) => body.append(k, v));
      pics.forEach((p, i) => body.append("files", p.blob, `photo-${i + 1}.jpg`));
      const made = await api("/listings", { method: "POST", form: body });
      navigate(`/item/${made.id}`);
    });
  };

  if (optionsError || itemError) return <Page narrow><Problem error={optionsError || itemError} retry={reload} /></Page>;
  if (!options || (id && !item)) return <Page narrow><Loading /></Page>;
  if (id && !item.mine) return <Page narrow><Problem error="Only the giver can edit this item." /></Page>;

  const choice = (k, label, list) => (
    <div>
      <label className="label" htmlFor={k}>{label}</label>
      <select id={k} className="input" value={form[k]} onChange={set(k)} required>
        <option value="" disabled>Choose one</option>{list.map((x) => <option key={x}>{x}</option>)}
      </select>
    </div>
  );
  return (
    <Page narrow>
      <h1 className="text-3xl sm:text-4xl">{id ? "Edit your item" : "What would you like to give?"}</h1>
      <p className="mt-3 text-gray">If you'd hand it to a friend, it belongs here. <Link className="link" to="/safety#not-allowed" target="_blank">What can't be listed</Link></p>
      {wanted && <p className="mt-5 border-l-4 border-navy bg-navy-soft px-4 py-3">{wanted.person.name} needs this: <span className="font-semibold">{wanted.title}</span>. We'll let them know as soon as you offer it.</p>}
      <form className="mt-8 space-y-6" onSubmit={submit}>
        {!id && (
          <fieldset>
            <legend className="label">Photos (up to {options.max_photos})</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {pics.map((p, i) => (
                <div key={p.url} className="relative aspect-square overflow-hidden rounded-[10px] bg-mist">
                  <img src={p.url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                  <button type="button" className="absolute inset-x-0 bottom-0 min-h-[40px] bg-white/95 text-sm font-medium" aria-label={`Remove photo ${i + 1}`}
                    onClick={() => { URL.revokeObjectURL(p.url); setPics(pics.filter((x) => x !== p)); }}>Remove</button>
                </div>
              ))}
              {pics.length < options.max_photos && (
                <button type="button" className="aspect-square border-2 rounded-[10px] border-dashed border-[#8A8A86] p-3 text-[0.9375rem] font-medium hover:border-navy hover:bg-navy-soft"
                  disabled={add.busy} onClick={() => pick.current.click()}>{add.busy ? "Preparing" : pics.length ? "Add another" : "Add photo"}</button>
              )}
            </div>
            <input ref={pick} type="file" accept="image/*" multiple hidden onChange={addPhotos} data-testid="photos" />
            <p className="mt-2 text-sm font-medium text-navy" role="status">{help}</p>
            <Problem error={add.error} />
          </fieldset>
        )}
        <div>
          <label className="label" htmlFor="title">What is it?</label>
          <input id="title" className="input" value={form.title} onChange={set("title")} required minLength={3} maxLength={80} placeholder="Desk lamp" />
        </div>
        <div>
          <label className="label" htmlFor="description">Anything to know? <span className="font-normal text-gray">(optional)</span></label>
          <textarea id="description" className="input min-h-[110px]" value={form.description} onChange={set("description")} maxLength={1000} placeholder="Size, age, scratches, the drawer that sticks" />
        </div>
        <div className="grid gap-6 sm:grid-cols-2">{choice("category", "Category", options.categories)}{choice("condition", "Condition", options.conditions)}</div>
        {!id && <div><PlacePicker value={place} onChange={setPlace} label="Where is it?" /><p className="mt-1.5 text-sm text-gray">Shown as a city and a rough distance.</p></div>}
        <div>
          <label className="label" htmlFor="contact">Contact details <span className="font-normal text-gray">(optional)</span></label>
          <input id="contact" className="input" value={form.contact} onChange={set("contact")} maxLength={80} placeholder="Messenger, Viber or phone" autoComplete="off" />
          <p className="mt-1.5 text-sm text-gray">People can always message you here, so this is up to you.</p>
          {form.contact.trim() && (
            <div className="mt-4"><label className="label" htmlFor="contact_for">Who can see them?</label>
              <select id="contact_for" className="input" value={form.contact_for} onChange={set("contact_for")}><option value="picked">Only the person I pick</option><option value="members">Any signed-in member</option></select></div>
          )}
        </div>
        <label className="flex gap-3"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" checked={form.donate} onChange={(e) => setForm({ ...form, donate: e.target.checked })} />
          <span>I'm happy for this to be donated<span className="block text-sm text-gray">If nobody nearby takes it, Trenston may message you about passing it to someone who needs it. It's always your choice.</span></span></label>
        <Problem error={save.error} />
        <button className="btn" type="submit" disabled={save.busy || add.busy || (!id && !place)}>{save.busy ? "Saving" : id ? "Save changes" : "Offer it"}</button>
      </form>
      {id && <EditPhotos item={item} most={options.max_photos} />}
    </Page>
  );
}

function EditPhotos({ item, most }) {
  const [list, setList] = useState(item.photos);
  const pick = useRef(null);
  const act = useAction();
  const add = (e) => {
    const files = [...e.target.files].slice(0, most - list.length);
    e.target.value = "";
    act.run(async () => {
      const body = new FormData();
      for (const f of files) body.append("files", await shrink(f), "photo.jpg");
      setList((await api(`/listings/${item.id}/photos`, { method: "POST", form: body })).photos);
    });
  };
  return (
    <section className="mt-12 border-t border-line pt-7">
      <h2 className="text-xl">Photos</h2><p className="mt-1 text-gray">These save straight away.</p>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {list.map((src, i) => (
          <div key={src} className="relative aspect-square overflow-hidden rounded-[10px] bg-mist"><img src={src} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
            {list.length > 1 && <button type="button" className="absolute inset-x-0 bottom-0 min-h-[40px] bg-white/95 text-sm font-medium" aria-label={`Remove photo ${i + 1}`} disabled={act.busy}
              onClick={() => act.run(async () => setList((await api(`/listings/${item.id}/photos/${i}`, { method: "DELETE" })).photos))}>Remove</button>}</div>
        ))}
        {list.length < most && <button type="button" className="aspect-square border-2 rounded-[10px] border-dashed border-[#8A8A86] p-3 font-medium hover:border-navy hover:bg-navy-soft" disabled={act.busy} onClick={() => pick.current.click()}>{act.busy ? "Saving" : "Add photo"}</button>}
      </div>
      <input ref={pick} type="file" accept="image/*" multiple hidden onChange={add} data-testid="more-photos" />
      <div className="mt-3"><Problem error={act.error} /></div>
    </section>
  );
}
