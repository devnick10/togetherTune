import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./app/App";
import "./styles/index.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Unable to find the root element to mount the application.");
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
