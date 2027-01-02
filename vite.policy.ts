import { loadEnv, type Plugin } from "vite";

/**
 * Tells the browser to run only our own code and talk only to our own database.
 * GitHub Pages cannot send security headers, so the rule goes inside each page. It is only in the built website.
 */
export function securityPolicy(): Plugin {
  let connect = "'self'";
  return {
    name: "security-policy",
    apply: "build",
    configResolved(config) {
      const url = loadEnv(config.mode, config.envDir || process.cwd(), "VITE_").VITE_SUPABASE_URL;
      if (url) { const { origin } = new URL(url); connect += ` ${origin} ${origin.replace(/^http/, "ws")}`; }
    },
    transformIndexHtml: () => [
      { tag: "meta", injectTo: "head-prepend", attrs: { "http-equiv": "Content-Security-Policy", content: [
        "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self' data:", "img-src 'self' data: blob:", "media-src 'self' blob:",
        `connect-src ${connect}`, "manifest-src 'self'", "base-uri 'none'", "form-action 'self'", "object-src 'none'",
      ].join("; ") } },
      { tag: "meta", injectTo: "head-prepend", attrs: { name: "referrer", content: "no-referrer" } },
    ],
  };
}
