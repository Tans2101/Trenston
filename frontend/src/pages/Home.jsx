import { Link, Navigate } from "react-router-dom";
import Shelf from "@/components/Shelf";
import { useSession } from "@/lib/session";

const STEPS = [
  ["List it", "Take a photo, add a line about it and choose a pickup spot. It goes up in about a minute."],
  ["Pick someone", "People in your community ask for it and say why. You choose who gets it."],
  ["Hand it over", "Agree a time in the chat, meet at the pickup spot and mark it collected."],
];
const SAFETY = [
  ["Members only", "Each school or building has its own board. You need an invite to see it."],
  ["No home addresses", "Pickups happen at spots your community has agreed on."],
  ["No money, ever", "Posts that ask for payment are refused."],
  ["Report and block", "Anyone can report a post or a chat. A person reviews it."],
];

export default function Home() {
  const { status, me } = useSession();
  if (status === "in" && me.community) return <Navigate to="/browse" replace />;
  const start = status === "in" ? "/join" : "/sign-up";
  return (
    <>
      <section className="on-navy bg-navy text-white">
        <div className="mx-auto grid max-w-6xl items-end gap-10 px-4 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-14">
          <div className="lg:pb-20">
            <h1 className="text-[2.6rem] leading-[1.04] sm:text-6xl">Give it away. Someone nearby needs it.</h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-[#D5DDEC]">
              List the things you don't use any more. People in your school or building ask for them, and you pick who gets each one. Everything is free.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link to={start} className="btn btn-white">Join your community</Link>
              {status === "out" && <Link to="/login" className="link py-2 font-medium">Sign in</Link>}
            </div>
          </div>
          <Shelf className="w-full pb-8 lg:pb-12" />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <h2 className="text-3xl sm:text-4xl">From your cupboard to someone who'll use it</h2>
        <ol className="mt-10 grid gap-8 sm:grid-cols-3 sm:gap-10">
          {STEPS.map(([title, body], i) => (
            <li key={title} className="border-t-2 border-ink pt-5">
              <h3 className="text-xl font-semibold tracking-tight">{i + 1}. {title}</h3>
              <p className="mt-2 leading-relaxed text-gray">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-mist">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1fr_1.5fr]">
          <div>
            <h2 className="text-3xl sm:text-4xl">Built for people who already share a place</h2>
            <Link to="/rules" className="link mt-5 inline-block py-2 font-medium">Read the rules</Link>
          </div>
          <dl className="grid gap-x-10 sm:grid-cols-2">
            {SAFETY.map(([title, body]) => (
              <div key={title} className="border-t border-[#C9C9C4] py-5">
                <dt className="font-semibold">{title}</dt><dd className="mt-1 leading-relaxed text-gray">{body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <h2 className="max-w-2xl text-3xl sm:text-4xl">Want this at your school or building?</h2>
        <p className="mt-4 max-w-xl leading-relaxed text-gray">Tell us where you are and who runs it. We set up your board, your pickup spots and an invite code.</p>
        <a className="btn mt-7" href="mailto:contact@trenston.com?subject=Set%20up%20a%20community">Ask for a board</a>
      </section>
    </>
  );
}
