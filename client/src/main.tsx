// Client entry: register the service worker (offline app shell), protect local data from eviction,
// start background sync, mount React. Started here, outside React, so StrictMode cannot run them twice.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import App from "./App.tsx";
import { mintaPenyimpananTetap } from "./lib/db.ts";
import { mulaiSinkronOtomatis } from "./lib/sync.ts";
import "./index.css";

registerSW({ immediate: true });
void mintaPenyimpananTetap();
mulaiSinkronOtomatis();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
