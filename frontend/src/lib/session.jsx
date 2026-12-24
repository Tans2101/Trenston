import { ClerkProvider, useAuth, useClerk } from "@clerk/clerk-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, setTokenSource } from "@/lib/api";
import { forget } from "@/lib/useLoad";

const KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || "";
/** Local testing only: the server ignores these tokens unless it runs in development mode too. */
export const DEV_AUTH = import.meta.env.VITE_DEV_AUTH === "1";

const Session = createContext(null);
export const useSession = () => useContext(Session);

function Provide({ ready, signedIn, getToken, signOut, children }) {
  const [me, setMe] = useState(null);
  const [error, setError] = useState(null);
  setTokenSource(getToken);

  const refresh = useCallback(async () => {
    try {
      const fresh = await api("/me");
      setMe(fresh);
      setError(null);
      return fresh;
    } catch (e) {
      setError(e);
      return null;
    }
  }, []);

  useEffect(() => {
    if (!ready) return undefined;
    forget();      // what one person saw is never shown to the next
    if (!signedIn) { setMe(null); setError(null); return undefined; }
    refresh();
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, 30000);
    return () => clearInterval(timer);
  }, [ready, signedIn, refresh]);

  const value = useMemo(() => ({
    status: !ready ? "loading" : !signedIn ? "out" : me ? "in" : error ? "error" : "loading",
    me, error, refresh, signOut,
  }), [ready, signedIn, me, error, refresh, signOut]);
  return <Session.Provider value={value}>{children}</Session.Provider>;
}

function ClerkBridge({ children }) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const clerk = useClerk();
  const token = useCallback(() => getToken(), [getToken]);
  const out = useCallback(() => clerk.signOut({ redirectUrl: "/" }), [clerk]);
  return <Provide ready={isLoaded} signedIn={!!isSignedIn} getToken={token} signOut={out}>{children}</Provide>;
}

function DevBridge({ children }) {
  const [name, setName] = useState(() => localStorage.getItem("dev-user"));
  const navigate = useNavigate();
  useEffect(() => {
    const sync = () => setName(localStorage.getItem("dev-user"));
    window.addEventListener("dev-user", sync);
    return () => window.removeEventListener("dev-user", sync);
  }, []);
  const token = useCallback(async () => (name ? `dev:${name}` : null), [name]);
  const out = useCallback(() => { localStorage.removeItem("dev-user"); setName(null); navigate("/"); }, [navigate]);
  return <Provide ready signedIn={!!name} getToken={token} signOut={out}>{children}</Provide>;
}

export function SessionProvider({ children }) {
  const navigate = useNavigate();
  if (DEV_AUTH) return <DevBridge>{children}</DevBridge>;
  return (
    <ClerkProvider
      publishableKey={KEY} signInUrl="/login" signUpUrl="/sign-up" afterSignOutUrl="/"
      routerPush={(to) => navigate(to)} routerReplace={(to) => navigate(to, { replace: true })}
      appearance={{ variables: { colorPrimary: "#0B2A5B", borderRadius: "0px", fontFamily: "Inter, system-ui, sans-serif" } }}
    >
      <ClerkBridge>{children}</ClerkBridge>
    </ClerkProvider>
  );
}
