import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "@fontsource-variable/inter";
import "./style.css";
import "./timeline.css";
import "./optics.css";
import "./settings.css";
import "./command.css";
import "./graph.css";
import "./buttonFeedback.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
