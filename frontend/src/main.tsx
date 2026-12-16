import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "@fontsource-variable/atkinson-hyperlegible-next";
import "./index.css";

const container = document.getElementById("root")!;
const app = (
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
const currentPath = window.location.pathname.replace(/(.)\/+$/, "$1");

// Páginas pré-renderizadas reaproveitam o HTML; as demais (casca vazia) renderizam do zero.
if (container.dataset.prerendered === currentPath) {
  ReactDOM.hydrateRoot(container, app);
} else {
  ReactDOM.createRoot(container).render(app);
}
