import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Empty, Loading, Page, Problem } from "@/components/ui";
import { ago } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

export default function Updates() {
  const { refresh } = useSession();
  const { data, error, reload } = useLoad("/updates");
  useEffect(() => { if (data) refresh(); }, [data, refresh]);
  return (
    <Page narrow>
      <h1 className="text-3xl sm:text-4xl">Updates</h1>
      <div className="mt-7">
        <Problem error={error} retry={reload} />
        {!data && !error && <Loading />}
        {data && !data.length && <Empty title="Nothing yet"><p>Requests, pickups and alerts show up here. Search for something and choose "Tell me when something new matches" to set an alert.</p></Empty>}
        <ul className="divide-y divide-line border-y border-line empty:hidden">
          {data?.map((u) => (
            <li key={u.id}><Link to={u.path} className="flex items-start gap-3 py-4 hover:bg-mist">
              <span className={`mt-2 h-2.5 w-2.5 shrink-0 ${u.new ? "bg-navy" : ""}`}>{u.new && <span className="sr-only">New</span>}</span>
              <span className="min-w-0"><span className={`block break-words ${u.new ? "font-semibold" : ""}`}>{u.text}</span><span className="text-sm text-gray">{ago(u.created_at)}</span></span>
            </Link></li>
          ))}
        </ul>
      </div>
    </Page>
  );
}
