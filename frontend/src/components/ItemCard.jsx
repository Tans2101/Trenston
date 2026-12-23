import { Link } from "react-router-dom";
import { Tag } from "@/components/ui";
import { ago, ITEM_LABEL } from "@/lib/format";

export default function ItemCard({ item, note }) {
  const quiet = item.status !== "available";
  return (
    <article className="group relative">
      <div className="aspect-[4/3] overflow-hidden bg-mist">
        <img src={item.photos[0]} alt="" loading="lazy" className={`h-full w-full object-cover ${quiet ? "opacity-55" : ""}`} />
      </div>
      <div className="mt-3 flex items-start justify-between gap-3">
        <h2 className="min-w-0 break-words text-base leading-snug">
          <Link to={`/item/${item.id}`} className="after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-4">{item.title}</Link>
        </h2>
        {quiet && <Tag>{ITEM_LABEL[item.status]}</Tag>}
      </div>
      <p className="mt-1 text-sm text-gray">{note || `${item.condition}, ${item.pickup_spot}`}</p>
      {!note && <p className="text-sm text-gray">{ago(item.created_at)}</p>}
    </article>
  );
}
