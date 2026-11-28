import { evenementEmailDu } from './alertes-email';
import type { Convention } from './conventions';

export const PUSH_PLAFOND = 20;
export const PUSH_TENTATIVES_MAX = 3;
export const PUSH_DELAI_REPRISE_MS = 15 * 60 * 1000;
export const PUSH_DELAI_TEST_MS = 60 * 1000;

/** Ne jamais accepter une URL arbitraire stockée par un navigateur (SSRF). */
export function endpointPushAutorise(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash) return false;
    const h = u.hostname.toLowerCase();
    return h === 'fcm.googleapis.com' || h === 'updates.push.services.mozilla.com' ||
      h === 'push.services.mozilla.com' || h === 'web.push.apple.com' ||
      h.endsWith('.push.apple.com') || h === 'wns.windows.com' || h.endsWith('.notify.windows.com');
  } catch { return false; }
}

export function compteRecoitPush(role: { role: string; actif: boolean } | null | undefined): boolean {
  return !!role?.actif && (role.role === 'agent' || role.role === 'directeur');
}

/** Même calendrier que les e-mails : aucun seuil supplémentaire ni dépendance à leur livraison. */
export function evenementPushDu(c: Convention, now: Date) {
  return evenementEmailDu(c, now);
}

export function cleEvenementPush(id: string, moment: string): string {
  return `${id}:${new Date(moment).toISOString()}`;
}

export type QuittancePush = {
  convention_id: string;
  moment_evenement: string;
  statut: string;
  tentatives: number;
  definitif: boolean;
  prochaine_tentative: string | null;
};
export function pushPeutReessayer(r: QuittancePush | undefined, now: Date): boolean {
  if (!r) return true;
  if (r.statut === 'envoye' || r.definitif || r.tentatives >= PUSH_TENTATIVES_MAX) return false;
  return !r.prochaine_tentative || new Date(r.prochaine_tentative).getTime() <= now.getTime();
}

export function echecPush(statut: number | null) {
  if (statut === 404 || statut === 410) return { retirer: true, temporaire: false, motif: 'Cet appareil n’est plus abonné.' };
  if (statut === 429 || statut === null || statut >= 500) return { retirer: false, temporaire: true, motif: 'Service momentanément indisponible ; nouvel essai dans 15 minutes, au maximum trois essais.' };
  return { retirer: false, temporaire: false, motif: 'Notification refusée : vérifier la configuration des clés et de l’appareil.' };
}

export function lienConventionPush(id: string | undefined): string {
  return id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ? `/service-prive#convention=${id}` : '/service-prive';
}
