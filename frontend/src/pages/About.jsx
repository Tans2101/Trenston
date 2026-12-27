import { Link } from "react-router-dom";
import { Page } from "@/components/ui";

export default function About() {
  return (
    <Page narrow>
      <p className="eyebrow">About Trenston</p>
      <h1 className="display mt-4 text-4xl leading-[1.08] sm:text-5xl">Someone near you needs what you don't.</h1>
      <div className="mt-8 space-y-5 text-lg leading-relaxed">
        <p>Trenston is where people in the Philippines give things to each other. You offer something you no longer use, and it goes to someone nearby who needs it. You can ask for things too. Nobody pays for anything.</p>
        <p>Most homes have a few good things nobody touches: a school bag, a stack of books, a chair in the corner. Not far away, somebody is going without one. Those two people usually never meet. Trenston is here so they can.</p>
      </div>
      <dl className="mt-12 divide-y divide-line border-y border-line">
        {[["Based in", "BGC, Taguig, Philippines"], ["Write to us", <a className="link break-words" href="mailto:tansherdhawan@gmail.com">tansherdhawan@gmail.com</a>]]
          .map(([k, v]) => <div key={k} className="grid grid-cols-[8rem_1fr] gap-4 py-3.5"><dt className="text-gray">{k}</dt><dd className="min-w-0">{v}</dd></div>)}
      </dl>
      <p className="mt-6 text-gray">Trenston used to be business software. That closed in December 2026, so older pages and reviews about it no longer apply.</p>
      <div className="mt-10 flex flex-wrap gap-3">
        <Link to="/give" className="btn">Give something</Link>
        <Link to="/" className="btn btn-line">See what's offered</Link>
      </div>
    </Page>
  );
}
