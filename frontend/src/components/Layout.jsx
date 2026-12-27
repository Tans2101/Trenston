import { useEffect, useRef } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigationType } from "react-router-dom";
import mark from "@/assets/trenston-mark-mono.svg";
import markWhite from "@/assets/trenston-mark-mono-white.svg";
import { Loading, Page, Problem } from "@/components/ui";
import pages from "@/lib/pages.json";
import { useSession } from "@/lib/session";

const SITE = "https://www.trenston.com";
const head = (tag, key, name, attr, value) => {
  let el = document.head.querySelector(`${tag}[${key}="${name}"]`);
  if (!value) { el?.remove(); return; }
  if (!el) { el = document.createElement(tag); el.setAttribute(key, name); document.head.append(el); }
  el.setAttribute(attr, value);
};
/** Tell the browser tab and search engines which page this is. */
export function describe({ title, about, path, hide }) {
  document.title = title;
  if (about) head("meta", "name", "description", "content", about);
  head("link", "rel", "canonical", "href", hide ? null : SITE + path);
  head("meta", "name", "robots", "content", hide ? "noindex" : null);
}
const spots = new Map();

/** New pages start at the top. Going back returns to where you were. Each page gets its own tab title. */
export function ScrollTop() {
  const { pathname, hash, key } = useLocation();
  const how = useNavigationType();
  useEffect(() => { window.history.scrollRestoration = "manual"; }, []);
  useEffect(() => {
    const page = pages[pathname];
    if (page) describe({ ...page, path: pathname, hide: page.private });
    else if (!/^\/(item|person)\/[^/]+$/.test(pathname)) describe({ title: pathname.startsWith("/messages/") ? "Chat | Trenston" : "Trenston", hide: true });
    const spot = hash && document.getElementById(hash.slice(1));
    const y = how === "POP" ? spots.get(key) : undefined;
    if (y !== undefined) window.scrollTo(0, y); else if (spot) spot.scrollIntoView(); else window.scrollTo(0, 0);
    const save = () => spots.set(key, window.scrollY);
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, [pathname, hash, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

const Badge = ({ n }) => (n ? <span className="ml-1.5 inline-block min-w-[1.25rem] bg-navy px-1 text-center text-xs font-semibold leading-5 text-white">{n > 99 ? "99+" : n}<span className="sr-only"> unread</span></span> : null);

const tab = ({ isActive }) => `inline-flex min-h-[44px] items-center whitespace-nowrap border-b-2 text-[0.9375rem] ${isActive ? "border-navy font-semibold text-ink" : "border-transparent text-gray hover:text-ink"}`;
const Logo = ({ src, className = "" }) => <span className={`flex items-center gap-2 text-xl sm:gap-2.5 sm:text-[1.375rem] font-bold tracking-[-0.02em] ${className}`}><img src={src} alt="" className="h-7 w-7 sm:h-8 sm:w-8" />Trenston</span>;
const bottom = ({ isActive }) => `flex min-h-[56px] flex-1 items-center justify-center border-t-2 text-sm font-medium ${isActive ? "border-navy text-navy" : "border-transparent"}`;

export function Header() {
  const { status, me } = useSession();
  const inside = status === "in";
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white">
      <div className="mx-auto flex h-[4.5rem] max-w-7xl items-center gap-3 px-4 sm:gap-5 sm:px-6">
        <Link to="/" className="shrink-0 py-2"><Logo src={mark} /></Link>
        <nav aria-label="Main" className="ml-auto flex items-center gap-4 sm:gap-6">
          <NavLink to="/" end className={(x) => `${tab(x)} !hidden sm:!inline-flex`}>Offered</NavLink>
          <NavLink to="/wanted" className={(x) => `${tab(x)} ${inside ? "!hidden sm:!inline-flex" : "max-[359px]:!hidden"}`}>Needed</NavLink>
          {inside ? (
            <>
              <NavLink to="/messages" className={(x) => `${tab(x)} !hidden sm:!inline-flex`}>Inbox<Badge n={me.unread + me.updates} /></NavLink>
              <NavLink to="/account" className={(x) => `${tab(x)} !hidden sm:!inline-flex`}>You</NavLink>
            </>
          ) : <Link to="/login" className={tab({})}>Sign in</Link>}
          <Link to="/give" className={`btn btn-sweep min-h-[40px] gap-0 whitespace-pre px-4 py-1.5 ${inside ? "!hidden sm:!inline-flex" : ""}`}>Give<span className="hidden sm:inline"> something</span></Link>
        </nav>
      </div>
    </header>
  );
}

function BottomNav() {
  const { status, me } = useSession();
  if (status !== "in") return null;
  return (
    <nav aria-label="Quick links" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] sm:hidden">
      <NavLink to="/" end className={bottom}>Offered</NavLink>
      <NavLink to="/wanted" className={bottom}>Needed</NavLink>
      <NavLink to="/give" className={bottom}>Give</NavLink>
      <NavLink to="/messages" className={bottom}>Inbox<Badge n={me.unread + me.updates} /></NavLink>
      <NavLink to="/account" className={bottom}>You</NavLink>
    </nav>
  );
}

const LINKS = {
  "Give and ask": [["/give", "Give something"], ["/", "What's being offered"], ["/wanted", "What people need"]],
  Trenston: [["/about", "About"], ["/help", "How it works"], ["/safety", "Safety and rules"], ["/privacy", "Privacy"], ["/terms", "Terms"]],
};
const SOCIAL = [["https://www.instagram.com/usetrenston/", "Instagram"], ["https://www.linkedin.com/company/trenston/", "LinkedIn"]];
const foot = "inline-block py-1.5 text-sm text-[#B5B5B5] underline-offset-4 hover:text-white hover:underline";

function Footer() {
  const inside = useSession().status === "in";
  const { pathname } = useLocation();
  // Inside the app on a phone, only the account page carries the footer, as an app would.
  const phone = pathname.startsWith("/messages") ? "hidden" : !inside ? "" : pathname === "/account" ? "pb-16 sm:pb-0" : "hidden sm:block";
  return (
    <footer className={`on-navy bg-ink text-white ${phone}`}>
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.6fr_1fr_1fr]">
        <div>
          <Logo src={markWhite} />
          <p className="mt-5 text-2xl font-medium tracking-[-0.02em]">Pass it on.</p>
          <a className={`${foot} mt-4`} href="mailto:tansherdhawan@gmail.com">tansherdhawan@gmail.com</a>
        </div>
        {Object.entries(LINKS).map(([title, links]) => (
          <nav key={title} aria-label={title}><p className="text-sm font-semibold">{title}</p>
            <ul className="mt-3">{links.map(([to, name]) => <li key={to}><Link className={foot} to={to}>{name}</Link></li>)}</ul></nav>
        ))}
      </div>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 border-t border-white/15 px-4 py-5 text-sm text-[#B5B5B5] sm:px-6">
        <p>© {new Date().getFullYear()} Trenston, BGC, Taguig</p>
        <p className="flex gap-6">{SOCIAL.map(([href, name]) => <a key={name} className={foot} href={href} target="_blank" rel="noopener noreferrer">{name}</a>)}</p>
      </div>
    </footer>
  );
}

export default function Layout() {
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:bg-white focus:p-3">Skip to content</a>
      <Header />
      <main id="main" className="flex-1 pb-[calc(3.5rem+env(safe-area-inset-bottom))] sm:pb-0"><Outlet /></main>
      <Footer />
      <BottomNav />
    </div>
  );
}

/** Signed in, and (unless `anywhere`) finished setting up. */
export function Members({ anywhere }) {
  const { status, me, error, refresh, signOut } = useSession();
  const { pathname, search } = useLocation();
  const wasIn = useRef(false);
  if (status === "in") wasIn.current = true;
  if (status === "loading") return <Page><Loading /></Page>;
  // Someone who just signed out goes home. Someone who arrived signed out is asked to sign in.
  if (status === "out" && wasIn.current) return <Navigate to="/" replace />;
  if (status === "out") return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}`} replace />;
  if (status === "error") {
    return <Page narrow><Problem error={error} retry={refresh} /><button type="button" className="link mt-5" onClick={signOut}>Sign out</button></Page>;
  }
  if (!anywhere && !me.ready) return <Navigate to={`/welcome?next=${encodeURIComponent(pathname + search)}`} replace />;
  return <Outlet />;
}
