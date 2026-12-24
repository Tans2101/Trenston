import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import Oops from "@/components/Oops";
import { PlaceProvider } from "@/lib/place";
import { SessionProvider } from "@/lib/session";
import "./index.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Oops><BrowserRouter>
      <SessionProvider><PlaceProvider><App /></PlaceProvider></SessionProvider>
    </BrowserRouter></Oops>
  </React.StrictMode>,
);
