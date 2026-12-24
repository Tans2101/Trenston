import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import Avatar from "@/components/Avatar";
import ItemCard from "@/components/ItemCard";
import { describe } from "@/components/Layout";
import { Empty, Loading, Page, Problem } from "@/components/ui";
import { count, monthYear } from "@/lib/format";
import { useLoad } from "@/lib/useLoad";

export default function Person() {
  const { id } = useParams();
  const { data: p, error } = useLoad(`/people/${encodeURIComponent(id)}`);
  const name = p?.name;
  // Kept out of search engines: a person's page is for people using the site.
  useEffect(() => { describe({ title: name ? `${name} | Trenston` : "Trenston", hide: true }); }, [name]);
  if (!p) return <Page>{error ? <><Problem error={error} /><Link className="link mt-5 inline-block py-2" to="/">Look around</Link></> : <Loading />}</Page>;
  return (
    <Page>
      <header className="flex items-center gap-5 border-b border-line pb-8">
        <Avatar name={p.name} size="lg" />
        <div className="min-w-0">
          <h1 className="break-words text-3xl sm:text-4xl">{p.name}</h1>
          <p className="mt-1.5 text-gray">{[p.area.split(",")[0], p.since && `here since ${monthYear(p.since)}`, p.given ? `${count(p.given, "item")} given away` : "new here"].filter(Boolean).join(", ")}</p>
          {p.me && <Link className="link mt-1 inline-block py-1.5 text-sm" to="/account">This is what others see. Go to your account</Link>}
        </div>
      </header>
      <h2 className="mt-9 text-2xl">{p.items.length ? "Giving away now" : "Nothing up right now"}</h2>
      {p.items.length ? (
        <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 xl:grid-cols-5">{p.items.map((i) => <ItemCard key={i.id} item={i} />)}</div>
      ) : <div className="mt-6"><Empty title="Check back later"><p>In the meantime, plenty of other people are clearing out.</p><Link to="/" className="btn mt-5">See what's free</Link></Empty></div>}
    </Page>
  );
}
