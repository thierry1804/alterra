import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { initAppUpdate } from "./lib/app-update";
import { initInstallPrompt } from "./lib/install-prompt";
import "@fontsource-variable/bricolage-grotesque/wght.css";
import "./index.css";

initAppUpdate();
initInstallPrompt();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
