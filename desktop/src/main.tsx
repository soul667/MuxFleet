import React from "react";
import ReactDOM from "react-dom/client";
import "@mantine/core/styles.css";
import "@xterm/xterm/css/xterm.css";
import "./styles.css";
import { ErrorBoundary } from "./components/ErrorBoundary";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
