import { Link } from "react-router-dom";
import Shelf from "@/components/Shelf";
import { distance } from "@/lib/format";
import { useLoad } from "@/lib/useLoad";

export function Hero() {
  return (
    <section className="border-b border-line">
      <div className="mx-auto grid max-w-7xl items-center gap-x-14 px-4 sm:px-6 md:grid-cols-[1.25fr_1fr]">
        <div className="py-9 lg:py-10">
          <p className="eyebrow">Filipinos helping each other</p>
          <h1 className="display mt-4 text-[2.7rem] leading-[1.15] sm:text-[3.5rem] lg:text-[4rem]">Give it to someone who <span className="mark">needs it</span></h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-gray">Something you've stopped using could really help someone near you. Offer it here, or ask for something you need. Nobody pays for anything.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/give" className="btn btn-sweep">Give something</Link>
            <Link to="/wanted?new=" className="btn btn-line btn-sweep">Ask for something</Link>
          </div>
        </div>
        <Shelf className="mx-auto hidden w-full max-w-md md:block" />
      </div>
    </section>
  );
}

/** What people near you have asked for. This comes before the items, because it's the reason for them. */
export function Needs({ query }) {
  const { data } = useLoad(`/wanted?${query}`);
  if (!data) return null;
  const items = data.items.slice(0, 3);
  return (
    <section className="mb-12" aria-labelledby="needs">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h2 id="needs" className="display text-3xl md:text-4xl">Can you help?</h2>
        {!!items.length && <Link to="/wanted" className="link min-h-[44px] py-2 font-medium">Everything people need</Link>}
      </div>
      {items.length ? (
        <ul className="mt-5 grid gap-3 md:grid-cols-3">
          {items.map((w) => (
            <li key={w.id} className="flex flex-col rounded-[10px] border border-line p-5">
              <p className="text-sm text-gray">{w.mine ? "You need" : `${w.person.name} needs`}</p>
              <h3 className="mt-1 break-words text-lg font-semibold tracking-tight">{w.title}</h3>
              {w.note && <p className="mt-1.5 line-clamp-3 break-words text-[0.9375rem] leading-relaxed text-gray">{w.note}</p>}
              <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4">
                <span className="text-sm text-gray">{distance(w)}</span>
                {w.mine ? <Link to="/account?show=asked" className="btn btn-line min-h-[40px] px-3.5 py-1.5 text-sm">Manage</Link> : <Link to={`/give?wanted=${w.id}`} className="btn btn-line min-h-[40px] px-3.5 py-1.5 text-sm">I can give one</Link>}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-[10px] bg-mist p-5">
          <p className="max-w-xl">Need something for school, work or home? Say what it is and why, and people nearby will see it here.</p>
          <Link to="/wanted?new=" className="btn btn-line">Ask for something</Link>
        </div>
      )}
    </section>
  );
}

const STEPS = [
  ["Offer it", "Take a photo of something you no longer use and say what shape it's in. It takes about a minute."],
  ["Choose who it helps", "People tell you why they need it. You decide who it goes to."],
  ["Hand it over", "Agree on a time and a place, and pass it on. They can leave you a thank-you note."],
];

export function Story() {
  return (
    <>
      <section className="on-navy bg-ink text-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-20">
          <h2 className="display max-w-3xl text-4xl leading-[1.05] md:text-[3.25rem]">It can help someone more than you know.</h2>
          <ol className="mt-10 grid gap-10 md:grid-cols-3">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="border-t border-white/30 pt-6">
                <h3 className="text-xl font-semibold tracking-tight"><span className="mr-2 text-[#F2C94C]">{i + 1}</span>{title}</h3>
                <p className="mt-3 leading-relaxed text-[#B5B5B5]">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <section className="mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 md:grid-cols-2 md:py-20">
        <div>
          <h2 className="display text-3xl leading-[1.1] md:text-4xl">Need something? Ask.</h2>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-gray">A school bag, a desk, a cooking pot. Say what would help and why. Someone nearby may have one they'd be glad to give.</p>
          <Link to="/wanted?new=" className="btn btn-line mt-6">Ask for something</Link>
        </div>
        <div>
          <h2 className="display text-3xl leading-[1.1] md:text-4xl">Rather donate it?</h2>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-gray">When you offer something, you can tick a box to say you're happy for it to be donated. If nobody nearby takes it, we may ask you about passing it to someone who needs it.</p>
          <Link to="/give" className="btn btn-line mt-6">Give something</Link>
        </div>
      </section>
    </>
  );
}
