import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { Embed } from "./embed";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>{location.pathname.startsWith("/embed/") ? <Embed /> : <App />}</StrictMode>,
  );
}
