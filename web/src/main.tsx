import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { PaperPatterns } from "./papers.tsx";
import "./styles.css";
import "./plans.css";
import "./open.css";
import { startTheme } from "./theme.ts";
import { catchSharedLink } from "./sharedLink.ts";
import { registerWorker } from "./worker.ts";

catchSharedLink();
startTheme();
registerWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PaperPatterns />
    <App />
  </StrictMode>,
);
