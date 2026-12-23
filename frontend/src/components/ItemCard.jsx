import { Link } from "react-router-dom";
import { Tag } from "@/components/ui";
import { ago, distance, ITEM_LABEL } from "@/lib/format";

export default function ItemCard({ item, note }) {
  const quiet = item.status !== "available";
  return (
    <article className="group relative">
      <div className="relative aspect-square overflow-hidden rounded-[10px] bg-mist">
        <img src={item.thumb} alt="" loading="lazy" className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] ${quiet ? "opacity-55" : ""}`} />
        {quiet && <span className="absolute left-2 top-2"><Tag strong>{ITEM_LABEL[item.status]}</Tag></span>}
      </div>
      <h2 className="mt-2.5 break-words text-base tracking-tight leading-snug">
        <Link to={`/item/${item.id}`} className="after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-4">{item.title}</Link>
      </h2>
      <p className="mt-0.5 text-sm text-gray">{note || <><span className="font-semibold text-navy">Free</span> {distance(item)}, {ago(item.created_at)}</>}</p>
    </article>
  );
}
