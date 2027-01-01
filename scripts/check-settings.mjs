// Runs before the site is published. Stops if the Supabase settings are missing or not safe to show in public.
const url = process.env.VITE_SUPABASE_URL ?? "";
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
const stop = (message) => { console.error(`::error::${message}`); process.exit(1); };

if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) stop("VITE_SUPABASE_URL must look like https://abcdefgh.supabase.co, with nothing after .co");
if (!key) stop("VITE_SUPABASE_PUBLISHABLE_KEY is missing. Add it in Settings, Secrets and variables, Actions, on the Variables tab (not Secrets), with exactly this name.");
let role = key.startsWith("sb_publishable_") ? "anon" : "";
if (key.startsWith("eyJ")) try { role = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString()).role; } catch { /* not a key */ }
if (key.startsWith("sb_secret_") || role === "service_role") stop("This is a secret key. Delete it in Supabase now, because others may have seen it. Use the publishable (or anon) key here.");
if (role !== "anon") stop("VITE_SUPABASE_PUBLISHABLE_KEY is not a publishable (or anon) key. Copy it again from Connect in Supabase.");
console.log("Settings look right.");
