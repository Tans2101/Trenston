import { SignIn, SignUp } from "@clerk/clerk-react";
import { useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { Page } from "@/components/ui";
import { safeNext } from "@/lib/format";
import { DEV_AUTH, useSession } from "@/lib/session";

function DevForm() {
  const [name, setName] = useState("");
  return (
    <form className="border border-line p-6" onSubmit={(e) => { e.preventDefault(); localStorage.setItem("dev-user", name.trim().toLowerCase()); window.dispatchEvent(new Event("dev-user")); }}>
      <label className="label" htmlFor="dev">Test name</label>
      <input id="dev" className="input" value={name} onChange={(e) => setName(e.target.value)} required pattern="[A-Za-z]+" />
      <button className="btn mt-4" type="submit">Sign in for testing</button>
    </form>
  );
}

export default function SignInPage({ mode }) {
  const [params] = useSearchParams();
  const { status } = useSession();
  const next = safeNext(params.get("next"));
  // Always through setup. It sends people straight on if they have already done it.
  const to = `/welcome?next=${encodeURIComponent(next)}`;
  const keep = params.get("next") ? `?next=${encodeURIComponent(next)}` : "";
  if (status === "in" || status === "error") return <Navigate to={to} replace />;
  return (
    <Page narrow>
      <h1 className="text-3xl sm:text-4xl">{mode === "up" ? "Make an account" : "Welcome back"}</h1>
      <p className="mb-8 mt-3 text-gray">{mode === "up" ? "It costs the same as everything else here." : "Let's see what's turned up."}</p>
      {DEV_AUTH ? <DevForm /> : mode === "up"
        ? <SignUp routing="path" path="/sign-up" signInUrl={`/login${keep}`} forceRedirectUrl={to} signInForceRedirectUrl={to} />
        : <SignIn routing="path" path="/login" signUpUrl={`/sign-up${keep}`} forceRedirectUrl={to} signUpForceRedirectUrl={to} />}
    </Page>
  );
}
