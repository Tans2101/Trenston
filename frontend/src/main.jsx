import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { PlaceProvider } from "@/lib/place";
import { SessionProvider } from "@/lib/session";
import "./index.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SessionProvider><PlaceProvider><App /></PlaceProvider></SessionProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
