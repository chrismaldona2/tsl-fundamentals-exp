import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import App from "./app.tsx";
import { configureDebugControls } from "./debug";

configureDebugControls({ enabled: import.meta.env.DEV });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
