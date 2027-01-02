import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/public-sans/latin-400.css";
import "@fontsource/public-sans/latin-500.css";
import "@fontsource/public-sans/latin-600.css";
import "@fontsource/public-sans/latin-700.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "../tokens.css";
import "../styles.css";
import "./theme";
import { USES_SAMPLE_DATA } from "../data/clearanceService";

// Another website could show the real portal inside its own page and trick staff into pressing a button.
const framed = !USES_SAMPLE_DATA && window.top !== window.self;

export const mount = (app: ReactNode) => createRoot(document.getElementById("root")!).render(
  framed ? <p className="page">For your safety, the portal does not open inside another website. <a href={location.href} target="_blank" rel="noopener">Open the portal</a></p> : <StrictMode>{app}</StrictMode>);
