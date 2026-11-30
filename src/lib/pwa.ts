// Seul module autorisé à enregistrer le worker de notifications (jamais en aperçu / dev).
import { contextePwaRefuse } from './pwa-contexte';

const CHEMIN_PUSH = '/push-sw.js';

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

export async function obtenirServiceWorkerPush(): Promise<ServiceWorkerRegistration> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    throw new Error('Ce navigateur ne permet pas les notifications.');
  }
  if (contexteRefuse()) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      regs
        .filter((r) => [r.active, r.installing, r.waiting].some((w) => w && ['/sw.js', CHEMIN_PUSH].includes(new URL(w.scriptURL).pathname)))
        .map((r) => r.unregister()),
    );
    throw new Error('Activez les notifications depuis le site publié, hors de l’aperçu.');
  }
  let registration: ServiceWorkerRegistration;
  try {
    // Même portée que l’ancien worker : mise à jour sans supprimer les abonnements.
    registration = await navigator.serviceWorker.register(CHEMIN_PUSH, { scope: '/', updateViaCache: 'none' });
  } catch {
    throw new Error('Les notifications ne peuvent pas démarrer. Vérifiez que /push-sw.js est accessible sur le site déployé.');
  }
  const actif = registration.active;
  if (actif?.state === 'activated' && new URL(actif.scriptURL).pathname === CHEMIN_PUSH) return registration;
  const worker = registration.installing ?? registration.waiting;
  if (!worker) throw new Error('Le service de notifications n’a pas démarré. Réessayez après le déploiement.');
  await new Promise<void>((resolve, reject) => {
    const terminer = (erreur?: Error) => {
      window.clearTimeout(timer);
      worker.removeEventListener('statechange', verifier);
      if (erreur) reject(erreur); else resolve();
    };
    const verifier = () => {
      if (worker.state === 'activated') terminer();
      else if (worker.state === 'redundant') terminer(new Error('Le service de notifications n’a pas pu être installé. Réessayez.'));
    };
    const timer = window.setTimeout(() => terminer(new Error('Le démarrage des notifications prend trop de temps. Vérifiez votre connexion puis réessayez.')), 8000);
    worker.addEventListener('statechange', verifier);
    verifier();
  });
  return registration;
}

export async function enregistrerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    await obtenirServiceWorkerPush();
  } catch (erreur) {
    // Le bouton Activer réessaie et affiche l’erreur au lieu de masquer le diagnostic.
    if (!contexteRefuse()) console.warn('Démarrage des notifications DCOP impossible.', erreur);
  }
}
