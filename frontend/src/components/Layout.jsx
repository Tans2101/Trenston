import { useEffect, useRef } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import wordmark from "@/assets/trenston-wordmark-black.svg";
import { Loading, Page, Problem } from "@/components/ui";
import { useSession } from "@/lib/session";

export function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

const Badge = ({ n }) => (n ? <span className="ml-1.5 inline-block min-w-[1.25rem] bg-navy px-1 text-center text-xs font-semibold leading-5 text-white">{n}<span className="sr-only"> unread</span></span> : null);

const tab = ({ isActive }) => `inline-flex min-h-[44px] items-center border-b-2 text-[0.9375rem] font-medium ${isActive ? "border-navy text-navy" : "border-transparent hover:border-line"}`;
const bottom = ({ isActive }) => `flex min-h-[56px] flex-1 items-center justify-center border-t-2 text-sm font-medium ${isActive ? "border-navy text-navy" : "border-transparent"}`;

export function Header() {
  const { status, me } = useSession();
  const inside = status === "in";
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-7 px-4 sm:px-6">
        <Link to="/" className="shrink-0 py-2"><img src={wordmark} alt="Trenston" className="h-[18px] w-auto" /></Link>
        <nav aria-label="Main" className="ml-auto flex items-center gap-5 sm:gap-6">
          <NavLink to="/" end className={(x) => `${tab(x)} !hidden sm:!inline-flex`}>Browse</NavLink>
          <NavLink to="/wanted" className={(x) => `${tab(x)} ${inside ? "!hidden sm:!inline-flex" : ""}`}>Wanted</NavLink>
          {inside ? (
            <>
              <NavLink to="/messages" className={(x) => `${tab(x)} !hidden sm:!inline-flex`}>Messages<Badge n={me.unread} /></NavLink>
              <NavLink to="/updates" className={tab}>Updates<Badge n={me.updates} /></NavLink>
              <NavLink to="/account" className={(x) => `${tab(x)} !hidden sm:!inline-flex`}>You</NavLink>
            </>
          ) : <Link to="/login" className={tab({})}>Sign in</Link>}
          <Link to="/give" className={`btn min-h-[40px] gap-0 whitespace-pre px-4 py-1.5 ${inside ? "!hidden sm:!inline-flex" : ""}`}>Give<span className="hidden sm:inline"> something</span></Link>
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
      <NavLink to="/" end className={bottom}>Browse</NavLink>
      <NavLink to="/wanted" className={bottom}>Wanted</NavLink>
      <NavLink to="/give" className={bottom}>Give</NavLink>
      <NavLink to="/messages" className={bottom}>Messages<Badge n={me.unread} /></NavLink>
      <NavLink to="/account" className={bottom}>You</NavLink>
    </nav>
  );
}

function Footer() {
  return (
    <footer className={`border-t border-line ${useSession().status === "in" ? "pb-20 sm:pb-0" : ""}`}>
      <div className="mx-auto flex max-w-6xl flex-wrap gap-x-7 gap-y-1 px-4 py-6 text-sm text-gray sm:px-6">
        <Link className="link py-2" to="/help">How it works</Link>
        <Link className="link py-2" to="/rules">Rules and safety</Link>
        <Link className="link py-2" to="/privacy">Privacy</Link>
        <Link className="link py-2" to="/terms">Terms</Link>
        <a className="link py-2" href="mailto:contact@trenston.com">contact@trenston.com</a>
      </div>
    </footer>
  );
}

export default function Layout() {
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:bg-white focus:p-3">Skip to content</a>
      <Header />
      <main id="main" className="flex-1"><Outlet /></main>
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
