import { describe, expect, it } from 'vitest';
import { compteRecoitPush, endpointPushAutorise, evenementPushDu, cleEvenementPush, pushPeutReessayer, echecPush, lienConventionPush, PUSH_PLAFOND, PUSH_DELAI_REPRISE_MS, type QuittancePush } from './push-regles';
import { contextePwaRefuse } from './pwa-contexte';
import type { Convention } from './conventions';

const convention: Convention = {
  id: '12345678-1234-4234-8234-123456789abc', pole: 'Partenariat National', cadre_juridique: 'Convention spécifique',
  partenaire_nom: 'Partenaire', partenaire_pays: 'Togo', partenaire_ville: null, thematique: null,
  date_signature: '2026-01-01', duree_mois: 12, date_echeance: '2026-12-31',
  preavis_mois: null, reconduction: 'Non reconductible', created_at: '2026-01-01T00:00:00Z',
  date_alerte: '2026-11-01', heure_alerte: '05:00',
};
const now = new Date('2026-11-01T05:00:00Z');
const receipt: QuittancePush = { convention_id: convention.id, moment_evenement: now.toISOString(), statut: 'echec', tentatives: 1, definitif: false, prochaine_tentative: '2026-11-01T05:15:00Z' };

describe('éligibilité des notifications DCOP', () => {
  it('notifie les agents et le Directeur actifs, pas les comptes en attente', () => {
    expect(compteRecoitPush({ role: 'agent', actif: true })).toBe(true);
    expect(compteRecoitPush({ role: 'directeur', actif: true })).toBe(true);
    expect(compteRecoitPush({ role: 'agent', actif: false })).toBe(false);
    expect(compteRecoitPush({ role: 'inconnu', actif: true })).toBe(false);
    expect(compteRecoitPush(null)).toBe(false);
  });
  it('attend exactement la date et l’heure choisies, sans seuil à cinq mois', () => {
    expect(evenementPushDu(convention, new Date('2026-11-01T04:59:59Z'))).toBeNull();
    expect(evenementPushDu(convention, now)?.cle).toBe('2026-11-01T05:00:00.000Z');
  });
  it('exclut les conventions expirées', () => expect(evenementPushDu({ ...convention, date_echeance: '2026-10-31' }, now)).toBeNull());
  it('exclut les archives', () => expect(evenementPushDu({ ...convention, archived: true }, now)).toBeNull());
  it('exclut la corbeille', () => expect(evenementPushDu({ ...convention, supprime_le: '2026-10-31T09:00:00Z' }, now)).toBeNull());
  it('respecte l’arrêt définitif partagé', () => expect(evenementPushDu({ ...convention, alarme_arretee_le: now.toISOString() }, now)).toBeNull());
  it('remplace l’heure initiale par le report et crée un événement distinct', () => {
    const report = { ...convention, alarme_reportee_jusqu_a: '2026-11-02T06:00:00Z' };
    expect(evenementPushDu(report, now)).toBeNull();
    const cible = new Date('2026-11-02T06:00:00Z');
    expect(evenementPushDu(report, cible)?.cle).toBe(cible.toISOString());
    expect(cleEvenementPush(convention.id, cible.toISOString())).not.toBe(cleEvenementPush(convention.id, now.toISOString()));
  });
});

describe('quittances et reprises limitées', () => {
  it('ne renvoie jamais un événement livré', () => expect(pushPeutReessayer({ ...receipt, statut: 'envoye' }, new Date('2026-11-02T00:00:00Z'))).toBe(false));
  it('ne reprend jamais un refus définitif', () => expect(pushPeutReessayer({ ...receipt, definitif: true }, new Date('2026-11-02T00:00:00Z'))).toBe(false));
  it('arrête les reprises après trois tentatives', () => expect(pushPeutReessayer({ ...receipt, tentatives: 3 }, new Date('2026-11-02T00:00:00Z'))).toBe(false));
  it('attend 15 minutes pour une reprise temporaire', () => {
    expect(PUSH_DELAI_REPRISE_MS).toBe(900000);
    expect(pushPeutReessayer(receipt, now)).toBe(false);
    expect(pushPeutReessayer(receipt, new Date('2026-11-01T05:15:00Z'))).toBe(true);
    expect(pushPeutReessayer(undefined, now)).toBe(true);
  });
  it('plafonne les envois à 20 par passage', () => expect(PUSH_PLAFOND).toBe(20));
  it.each([404, 410])('retire les appareils obsolètes : HTTP %i', (status) => expect(echecPush(status)).toMatchObject({ retirer: true, temporaire: false }));
  it.each([429, 503, null])('reprend les erreurs temporaires : %s', (status) => expect(echecPush(status)).toMatchObject({ retirer: false, temporaire: true }));
  it.each([400, 401, 403])('ne boucle pas sur les refus : HTTP %i', (status) => expect(echecPush(status)).toMatchObject({ retirer: false, temporaire: false }));
});

describe('destinations sûres', () => {
  it.each(['https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a'])('accepte un relais officiel : %s', (url) => expect(endpointPushAutorise(url)).toBe(true));
  it.each(['http://fcm.googleapis.com/a', 'https://127.0.0.1/a', 'https://fcm.googleapis.com.evil.example/a', 'https://evil.push.apple.com.evil.example/a', 'https://user:pass@fcm.googleapis.com/a', 'https://fcm.googleapis.com:8443/a', 'https://fcm.googleapis.com/a#fragment'])('refuse une destination dangereuse : %s', (url) => expect(endpointPushAutorise(url)).toBe(false));
  it('ouvre uniquement la convention privée avec un UUID valide', () => {
    expect(lienConventionPush(convention.id)).toBe(`/service-prive#convention=${convention.id}`);
    expect(lienConventionPush('https://example.org')).toBe('/service-prive');
    expect(lienConventionPush(undefined)).toBe('/service-prive');
  });
});

describe('notifications hors aperçu uniquement', () => {
  it.each(['id-preview--a.lovable.app', 'preview-12--a.lovable.app', 'project--a-dev.lovable.app', 'app.lovableproject-dev.com'])('bloque les aperçus même compilés : %s', (host) => expect(contextePwaRefuse(true, host, false, '')).toBe(true));
  it('autorise Vercel et le site publié, pas le développement, une iframe ou le mode désactivé', () => {
    expect(contextePwaRefuse(true, 'dcopuk.vercel.app', false, '')).toBe(false);
    expect(contextePwaRefuse(true, 'kara-public-portal.lovable.app', false, '')).toBe(false);
    expect(contextePwaRefuse(true, 'preview-v2--shop.example.com', false, '')).toBe(false);
    expect(contextePwaRefuse(false, 'localhost', false, '')).toBe(true);
    expect(contextePwaRefuse(true, 'dcopuk.vercel.app', true, '')).toBe(true);
    expect(contextePwaRefuse(true, 'dcopuk.vercel.app', false, '?sw=off')).toBe(true);
  });
});