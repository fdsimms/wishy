import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles.css";
import { startSeason } from "./season.ts";
import { catchSharedLink } from "./sharedLink.ts";
import { registerWorker } from "./worker.ts";

catchSharedLink();
startSeason();
registerWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
