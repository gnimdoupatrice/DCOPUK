// Seul module autorisé à enregistrer le Service Worker (jamais en aperçu / dev).
import { contextePwaRefuse } from './pwa-contexte';

function contexteRefuse(): boolean {
  const inIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();
  return contextePwaRefuse(import.meta.env.PROD, window.location.hostname, inIframe, window.location.search);
}

export async function enregistrerServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (contexteRefuse()) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      regs
        .filter((r) => [r.active, r.installing, r.waiting].some((w) => w && new URL(w.scriptURL).pathname === '/sw.js'))
        .map((r) => r.unregister()),
    );
    return;
  }
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    /* silencieux */
  }
}
