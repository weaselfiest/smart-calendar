import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App";
import "./styles.css";

// тема до первого рендера, чтобы не мигало
const savedTheme = localStorage.getItem("deadliner_theme");
document.documentElement.dataset.theme =
  savedTheme ?? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
