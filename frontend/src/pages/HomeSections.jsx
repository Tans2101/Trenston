import { Link } from "react-router-dom";
import Shelf from "@/components/Shelf";

export function Hero() {
  return (
    <section className="border-b border-line">
      <div className="mx-auto grid max-w-7xl items-center gap-x-14 px-4 sm:px-6 md:grid-cols-[1.25fr_1fr]">
        <div className="py-9 lg:py-10">
          <p className="eyebrow">The Philippines' free marketplace</p>
          <h1 className="display mt-4 text-[2.9rem] leading-[1.2] sm:text-[3.75rem] lg:text-[4.25rem]">Everything here is <span className="mark">free</span></h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-gray">People list things they've stopped using. See one you'd like? Message them, go and get it, and keep your money.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="#items" className="btn btn-sweep">See what's free</a>
            <Link to="/give" className="btn btn-line btn-sweep">Give something away</Link>
          </div>
        </div>
        <Shelf className="mx-auto hidden w-full max-w-md md:block" />
      </div>
    </section>
  );
}

const STEPS = [
  ["Find it", "Look around your area. Everything on the page costs the same amount, and that amount is zero."],
  ["Message them", "Say what you'd use it for and when you could come. The giver picks who gets it, so a good reason beats a fast thumb."],
  ["Go and get it", "Agree on a time and a place. Turn up, say thanks, carry it home."],
];

export function Story() {
  return (
    <>
      <section className="on-navy bg-ink text-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-20">
          <h2 className="display max-w-2xl text-4xl leading-[1.05] md:text-[3.25rem]">Shopping, minus the paying.</h2>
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
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-20">
        <h2 className="display max-w-3xl text-4xl leading-[1.05] md:text-[3.25rem]">Someone's about to buy what you're about to throw out.</h2>
        <p className="mt-5 max-w-lg text-lg leading-relaxed text-gray">Put it in front of them first. Take a photo, post it, and choose who takes it home.</p>
        <Link to="/give" className="btn btn-sweep mt-7">Give something away</Link>
      </section>
    </>
  );
}
