import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/public-sans/latin-400.css";
import "@fontsource/public-sans/latin-500.css";
import "@fontsource/public-sans/latin-600.css";
import "@fontsource/public-sans/latin-700.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "../styles.css";

export const mount = (app: ReactNode) => createRoot(document.getElementById("root")!).render(<StrictMode>{app}</StrictMode>);
