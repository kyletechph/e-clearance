// Light or dark. "auto" follows the phone or computer.
export type Theme = "auto" | "light" | "dark";
const KEY = "eclearance.theme";
const dark = matchMedia("(prefers-color-scheme: dark)");

export function savedTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "light" || saved === "dark" ? saved : "auto";
  } catch { return "auto"; }
}

function apply(theme = savedTheme()) {
  document.documentElement.dataset.theme = theme === "auto" ? (dark.matches ? "dark" : "light") : theme;
}

export function setTheme(theme: Theme) {
  try { localStorage.setItem(KEY, theme); } catch { /* Private browsing: it lasts until the page closes. */ }
  apply(theme);
}

apply();
dark.addEventListener("change", () => apply());
addEventListener("storage", (e) => { if (e.key === KEY) apply(); });
