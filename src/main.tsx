import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import BatchExportWidget from "./features/export/BatchExportWidget";
import "./styles.css";
import "./styles-overrides.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode><><App /><BatchExportWidget /></></React.StrictMode>,
);