import { Smartphone } from "lucide-react";
import { useInstall } from "../shared/install";
import { Notice } from "../shared/ui";

const PHONES: [string, string[]][] = [
  ["Android, in Chrome", ["Tap the three dots at the top right.", "Tap “Add to Home screen” or “Install app”.", "Tap Install or Add."]],
  ["iPhone, in Safari", ["Tap the Share button, the square with an arrow pointing up.", "Scroll down and tap “Add to Home Screen”.", "Tap Add."]],
];

export function AddToHome() {
  const { ready, done, install } = useInstall();
  return <>
    {done && <Notice kind="cleared" title="Added to this device" live>Open it from your home screen.</Notice>}
    {ready && <button type="button" className="btn large" onClick={() => void install()}><Smartphone size={22} aria-hidden />Add now</button>}
    {!done && PHONES.map(([phone, steps]) => (
      <section key={phone} className="sum tall how-to"><h2>{phone}</h2><ol>{steps.map((s) => <li key={s}>{s}</li>)}</ol></section>
    ))}
    <p className="muted">If you opened this page inside Messenger or Facebook, open it in Chrome or Safari first. On a shared phone, sign out when you finish.</p>
  </>;
}
