import { useCallback, useEffect, useRef, useState } from "react";
import { subscribe } from "../data/clearanceService";

/** Loads data and loads it again whenever any portal changes something. */
export function useData<T>(read: () => Promise<T>, key: string): { data?: T; error?: string } {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key });
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    let live = true, asked = 0, shown = 0;
    const run = () => {
      const mine = ++asked;
      const show = (next: { data?: T; error?: string }) => {
        if (!live || mine < shown) return; // a newer answer is already on screen
        shown = mine;
        // If a refresh fails, keep what is on screen instead of losing the person's work.
        setState((old) => (next.error && old.key === key && old.data !== undefined ? old : { key, ...next }));
      };
      latest.current().then((data) => show({ data }), (e: Error) => show({ error: e.message }));
    };
    run();
    const stop = subscribe(run);
    return () => { live = false; stop(); };
  }, [key]);
  return state.key === key ? state : {};
}

/** Runs a save, blocks double clicks and keeps the message if it fails. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const run = useCallback(async (work: () => Promise<unknown>) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}

/** Seconds left until a time, updated while it is above zero. */
export function useSecondsLeft(until: number): number {
  const [now, setNow] = useState(Date.now);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    setNow(Date.now());
    if (until <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [until]);
  return left;
}

/**
 * A USB scanner types very fast, then presses Enter. This catches that anywhere on the page,
 * so the scanner's Enter can never press a focused button such as "Mark as Cleared".
 */
export function useUsbScanner(onScan: (code: string) => void) {
  const latest = useRef(onScan);
  latest.current = onScan;
  useEffect(() => {
    let code = "", last = 0;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest?.("textarea, input:not([data-scan-input]), select, dialog")) return;
      const fast = e.timeStamp - last < 60;
      last = e.timeStamp;
      if (e.key === "Enter") {
        if (fast && code.length >= 4) {
          e.preventDefault();
          e.stopPropagation();
          latest.current(code);
        }
        code = "";
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        code = fast ? code + e.key : e.key;
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);
}
