import { Link, Navigate, Route, Routes } from "react-router-dom";
import Layout, { Members, ScrollTop } from "@/components/Layout";
import { Page } from "@/components/ui";
import About from "@/pages/About";
import Account from "@/pages/Account";
import Admin from "@/pages/Admin";
import Browse from "@/pages/Browse";
import Give from "@/pages/Give";
import Help from "@/pages/Help";
import Item from "@/pages/Item";
import Messages from "@/pages/Messages";
import Person from "@/pages/Person";
import { Privacy, Safety, Terms } from "@/pages/Policies";
import SignInPage from "@/pages/SignIn";
import Wanted from "@/pages/Wanted";
import Welcome from "@/pages/Welcome";

const NotFound = () => (
  <Page narrow><h1 className="text-3xl">Page not found</h1><p className="mt-3 text-gray">The link may be old. <Link className="link" to="/">Go to the home page</Link></p></Page>
);

export default function App() {
  return (
    <>
      <ScrollTop />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Browse />} />
          <Route path="item/:id" element={<Item />} />
          <Route path="person/:id" element={<Person />} />
          <Route path="wanted" element={<Wanted />} />
          <Route path="about" element={<About />} />
          <Route path="help" element={<Help />} />
          <Route path="login/*" element={<SignInPage mode="in" />} />
          <Route path="sign-up/*" element={<SignInPage mode="up" />} />
          <Route path="safety" element={<Safety />} />
          <Route path="rules" element={<Navigate to="/safety" replace />} />
          <Route path="privacy" element={<Privacy />} />
          <Route path="terms" element={<Terms />} />
          <Route element={<Members anywhere />}>
            <Route path="welcome" element={<Welcome />} />
            <Route path="admin" element={<Admin />} />
          </Route>
          <Route element={<Members />}>
            <Route path="account" element={<Account />} />
            <Route path="updates" element={<Navigate to="/messages?show=updates" replace />} />
            <Route path="give" element={<Give />} />
            <Route path="item/:id/edit" element={<Give />} />
            <Route path="messages" element={<Messages />} />
            <Route path="messages/:id" element={<Messages />} />
          </Route>
          <Route path="app/*" element={<Navigate to="/" replace />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  );
}
