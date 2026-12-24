import { Link } from "react-router-dom";
import { Page } from "@/components/ui";

const Out = ({ href, children }) => <a className="link" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

export default function About() {
  return (
    <Page narrow>
      <p className="eyebrow">About Trenston</p>
      <h1 className="display mt-4 text-4xl leading-[1.08] sm:text-5xl">Hi, I'm Tansher. I started Trenston.</h1>
      <div className="mt-8 space-y-5 text-lg leading-relaxed">
        <p>Trenston is a free marketplace for the Philippines. You list something you've stopped using, someone nearby messages you, and they come and get it. No price, no haggling, no fees.</p>
        <p>Most homes have a few good things nobody touches: a lamp, a stack of books, a chair in the corner. Nearby, somebody is about to pay for exactly that. I want those two people to find each other.</p>
      </div>

      <h2 className="mt-14 text-2xl">It didn't start this way</h2>
      <div className="mt-4 space-y-5 leading-relaxed">
        <p>Trenston began in 2026 as software for people running companies. I built it, launched it, and learned that very few people needed it. In December I closed it and started again with something simpler that anyone can use.</p>
        <p>So if an old search result or review mentions a CEO dashboard, that was us. It's gone, and the name now belongs to this.</p>
      </div>

      <h2 className="mt-14 text-2xl">Who's behind it</h2>
      <dl className="mt-4 divide-y divide-line border-y border-line">
        {[["Founder", <>Tansher Dhawan, <Out href="https://www.linkedin.com/in/tansherdhawan/">LinkedIn</Out></>], ["Legal operator", "Stuti Dhawan"], ["Based in", "BGC, Taguig, Philippines"], ["Write to us", <a className="link" href="mailto:contact@trenston.com">contact@trenston.com</a>]]
          .map(([k, v]) => <div key={k} className="grid grid-cols-[8rem_1fr] gap-4 py-3.5"><dt className="text-gray">{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <div className="mt-10 flex flex-wrap gap-3">
        <Link to="/" className="btn">See what's free</Link>
        <Link to="/give" className="btn btn-line">Give something away</Link>
      </div>
    </Page>
  );
}
