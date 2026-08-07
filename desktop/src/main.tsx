import ReactDOM from "react-dom/client";
import "@mantine/core/styles.css";
import "@xterm/xterm/css/xterm.css";
import "./styles.css";
import { bootExtensions } from "./extensions";
import { ErrorBoundary } from "./components/ErrorBoundary";
import App from "./App";

// Boot the extension system (builtin packages) before the first render so
// panel/command registries are populated synchronously.
bootExtensions();

// StrictMode is intentionally off: its dev-only double-mount races with
// ProseMirror/Crepe editor creation (async create/destroy on one DOM node).
ReactDOM.createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
