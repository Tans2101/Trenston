import { Link } from "react-router-dom";
import Shelf from "@/components/Shelf";

export function Hero() {
  return (
    <section className="border-b border-line">
      <div className="mx-auto grid max-w-7xl items-center gap-x-14 gap-y-4 px-4 sm:px-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="pb-10 pt-12 sm:pt-16 lg:py-24">
          <p className="eyebrow">The Philippines' free marketplace</p>
          <h1 className="display mt-5 text-[2.9rem] leading-[1.04] sm:text-6xl lg:text-[4.5rem]">Good things, going for <span className="mark">nothing</span></h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-gray">The lamp someone replaced. The bike their kid outgrew. It's all near you, and nobody wants money for it.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#items" className="btn">See what's free</a>
            <Link to="/give" className="btn btn-line">Give something away</Link>
          </div>
        </div>
        <Shelf className="mx-auto w-full max-w-xl pb-10 lg:pb-0" />
      </div>
    </section>
  );
}

const STEPS = [
  ["Find it", "Look around your area. Everything on the page costs the same amount, and that amount is zero."],
  ["Make your case", "Say what you'd use it for. The giver picks who gets it, so a good reason beats a fast thumb."],
  ["Go and get it", "Agree on a time and a public place. Turn up, say thanks, carry it home."],
];
export const QUESTIONS = [
  ["What's the catch?", "There isn't one. The giver wants the space back and you want the thing. We don't take a cut, because there's nothing to take a cut of."],
  ["Is any of it actually good?", "Some of it is nearly new. Some of it needs a screwdriver. Every listing has photos and a condition, so you'll know before you go."],
  ["Why would anyone give away something decent?", "Selling a used lamp means haggling with strangers over a used lamp. Plenty of people would rather see it go to someone who wants it."],
  ["Is it safe to meet someone?", "Meet in a busy public place, in daylight, and tell somebody where you're going. Nobody on here can see your address."],
];

export function Questions({ items }) {
  return (
    <div className="border-t border-ink">
      {items.map(([q, a]) => (
        <details key={q} className="group border-b border-line">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-semibold tracking-tight hover:text-navy [&::-webkit-details-marker]:hidden">
            {q}<span aria-hidden className="text-2xl font-normal leading-none transition-transform group-open:rotate-45">+</span>
          </summary>
          <p className="max-w-2xl pb-6 leading-relaxed text-gray">{a}</p>
        </details>
      ))}
    </div>
  );
}

export function Story() {
  return (
    <>
      <section className="on-navy bg-ink text-white">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 md:py-24">
          <h2 className="display max-w-2xl text-4xl leading-[1.05] md:text-[3.25rem]">Shopping, minus the paying.</h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="border-t border-white/30 pt-6">
                <h3 className="text-xl font-semibold tracking-tight"><span className="mr-2 text-[#F2C94C]">{i + 1}</span>{title}</h3>
                <p className="mt-3 leading-relaxed text-[#B5B5B5]">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <section className="mx-auto grid max-w-7xl gap-x-16 gap-y-14 px-4 py-20 sm:px-6 md:py-24 lg:grid-cols-2">
        <div>
          <h2 className="display text-4xl leading-[1.05] md:text-[3.25rem]">Someone's about to buy what you're about to throw out.</h2>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-gray">Put it in front of them first. Take a photo, post it, and choose who takes it home.</p>
          <Link to="/give" className="btn mt-8">Give something away</Link>
        </div>
        <div><h2 className="mb-6 text-2xl">Fair questions</h2><Questions items={QUESTIONS} /></div>
      </section>
    </>
  );
}
