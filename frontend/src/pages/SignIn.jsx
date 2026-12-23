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
  const keep = params.get("next") ? `?next=${encodeURIComponent(next)}` : "";
  if (status === "in" || status === "error") return <Navigate to={next} replace />;
  return (
    <Page narrow>
      <h1 className="text-3xl sm:text-4xl">{mode === "up" ? "Create your account" : "Sign in"}</h1>
      <p className="mb-8 mt-3 text-gray">{mode === "up" ? "Next, you'll enter your community's invite code." : "Welcome back."}</p>
      {DEV_AUTH ? <DevForm /> : mode === "up"
        ? <SignUp routing="path" path="/sign-up" signInUrl={`/login${keep}`} forceRedirectUrl={next} signInForceRedirectUrl={next} />
        : <SignIn routing="path" path="/login" signUpUrl={`/sign-up${keep}`} forceRedirectUrl={next} signUpForceRedirectUrl={next} />}
    </Page>
  );
}
