import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { AuthGate } from "./Auth";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/inter";
import "./styles.css";
import "./welcome.css";
import "./planner.css";
import "./studio.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthGate>{role => <App role={role} />}</AuthGate>
  </StrictMode>,
);
