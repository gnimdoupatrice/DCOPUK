import { createFileRoute } from '@tanstack/react-router';
import { createClient } from '@supabase/supabase-js';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { compteRecoitPush, endpointPushAutorise, evenementPushDu, cleEvenementPush, pushPeutReessayer, echecPush, lienConventionPush, PUSH_PLAFOND, PUSH_DELAI_REPRISE_MS, type QuittancePush } from '@/lib/push-regles';
import type { Convention } from '@/lib/conventions';

const URL_DB = 'https://yebrrcwlewbktsvggfrx.supabase.co';
const CLE_PUBLIQUE_DB = 'sb_publishable_V6Px8U6jSjPTYlKCZUPE9g_ekt8ivNi';
const commande = z.discriminatedUnion('action', [
  z.object({ action: z.literal('robot') }).strict(),
  z.object({ action: z.literal('test'), abonnementId: z.string().uuid() }).strict(),
]);
const clesSchema = z.object({
  publicKey: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
  privateKey: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  subject: z.string().refine((s) => /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || /^https:\/\/[^\s]+$/.test(s)),
});
type Appareil = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };
function secretValide(jeton: string, secret: string | undefined) {
  if (!secret || jeton.length > 4096) return false;
  const a = Buffer.from(jeton); const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
const reponse = (data: object, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

async function traiter(request: Request) {
  if (new URL(request.url).search) return reponse({ error: 'Paramètres non autorisés.' }, 400);
  // Ces lectures restent exclusivement dans le traitement serveur.
  const cleService = process.env['DCOP_SUPABASE_SERVICE_ROLE_KEY'];
  const configuration = clesSchema.safeParse({ publicKey: process.env['VAPID_PUBLIC_KEY'], privateKey: process.env['VAPID_PRIVATE_KEY'], subject: process.env['VAPID_SUBJECT'] });
  if (request.method === 'GET') return configuration.success
    ? reponse({ publicKey: configuration.data.publicKey })
    : reponse({ error: 'Les notifications ne sont pas encore configurées par l’administration.' }, 503);
  const jeton = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const robot = secretValide(jeton, process.env['ALERTES_CRON_SECRET'] || process.env['CRON_SECRET']);
  if (!jeton || jeton.length > 4096) return reponse({ error: 'Connexion requise.' }, 401);
  if (Number(request.headers.get('content-length') ?? 0) > 2048) return reponse({ error: 'Demande trop volumineuse.' }, 413);
  const texte = await request.text();
  if (texte.length > 2048) return reponse({ error: 'Demande trop volumineuse.' }, 413);
  let json: unknown;
  try { json = JSON.parse(texte); } catch { return reponse({ error: 'Demande invalide.' }, 400); }
  const parsed = commande.safeParse(json);
  if (!parsed.success) return reponse({ error: 'Demande invalide.' }, 400);
  if (parsed.data.action === 'robot' && !robot) return reponse({ error: 'Accès refusé.' }, 401);

  let userId: string | null = null;
  if (parsed.data.action === 'test') {
    // Un secret cron n'autorise pas à tester un appareil d'un membre.
    const auth = await fetch(`${URL_DB}/auth/v1/user`, { headers: { apikey: CLE_PUBLIQUE_DB, Authorization: `Bearer ${jeton}` }, signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!auth?.ok) return reponse({ error: 'Reconnectez-vous pour envoyer un test.' }, 401);
    const user = await auth.json() as { id?: string };
    if (!user.id) return reponse({ error: 'Connexion requise.' }, 401);
    userId = user.id;
  }
  if (!cleService || !configuration.success) return reponse({ error: 'Configuration des notifications incomplète.' }, 503);
  const vapid = configuration.data;
  // Vérifie que les deux clés correspondent avant de réserver le moindre événement.
  const { buildPushPayload } = await import('@block65/webcrypto-web-push');
  const db = createClient(URL_DB, cleService, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => {
    const headers = new Headers(init?.headers);
    if (cleService.startsWith('sb_')) headers.delete('authorization');
    headers.set('apikey', cleService);
    return fetch(input, { ...init, headers, signal: AbortSignal.timeout(10000) });
  } } });
  const roles = await db.from('dcop_roles').select('user_id,role,actif').eq('actif', true);
  if (roles.error) return reponse({ error: 'Les droits des comptes n’ont pas pu être vérifiés.' }, 503);
  const actifs = (roles.data ?? []).filter(compteRecoitPush).map((r) => r.user_id as string);
  if (userId && !actifs.includes(userId)) return reponse({ error: 'Votre compte doit être activé pour recevoir les notifications.' }, 403);
  if (!actifs.length) return reponse({ envoyes: 0, erreurs: 0 });

  async function envoyer(a: Appareil, payload: { title: string; body: string; tag: string; url: string; test: boolean }) {
    if (!endpointPushAutorise(a.endpoint)) return 400;
    try {
      const req = await buildPushPayload({ data: JSON.stringify(payload), options: { ttl: payload.test ? 60 : 300, urgency: 'normal', topic: payload.test ? 'dcop-test' : 'dcop-alertes' } }, { endpoint: a.endpoint, expirationTime: null, keys: { p256dh: a.p256dh, auth: a.auth } }, vapid);
      const res = await fetch(a.endpoint, { ...req, redirect: 'error', signal: AbortSignal.timeout(8000) });
      return res.status;
    } catch { return null; }
  }
  if (parsed.data.action === 'test' && userId) {
    const appareil = await db.from('dcop_push_abonnements').select('*').eq('id', parsed.data.abonnementId).eq('user_id', userId).maybeSingle();
    if (appareil.error) return reponse({ error: 'La liste des appareils n’est pas disponible.' }, 503);
    if (!appareil.data) return reponse({ error: 'Cet appareil ne vous appartient pas ou a été retiré.' }, 404);
    const reserve = await db.rpc('dcop_reserver_test_push', { p_appareil: appareil.data.id, p_user: userId });
    if (reserve.error) return reponse({ error: 'Appliquez la mise à jour des notifications avant de tester.' }, 503);
    if (!reserve.data) return reponse({ error: 'Attendez une minute avant de refaire un test.' }, 429);
    const status = await envoyer(appareil.data as Appareil, { title: 'DCOP — notification de test', body: 'Votre appareil reçoit les notifications DCOP.', tag: 'dcop-test', url: '/service-prive', test: true });
    if (status !== null && status >= 200 && status < 300) return reponse({ envoyes: 1 });
    const erreur = echecPush(status);
    if (erreur.retirer) await db.from('dcop_push_abonnements').delete().eq('id', appareil.data.id);
    return reponse({ error: erreur.motif }, 503);
  }

  const now = new Date();
  const conventions = await db.from('conventions').select('*').eq('archived', false).is('supprime_le', null).is('alarme_arretee_le', null);
  if (conventions.error) return reponse({ error: 'Lecture des alertes impossible.' }, 503);
  const dues = ((conventions.data ?? []) as Convention[]).flatMap((c) => {
    const evenement = evenementPushDu(c, now);
    return evenement ? [{ c, evenement }] : [];
  });
  if (!dues.length) return reponse({ envoyes: 0, erreurs: 0 });
  // Ordre stable, mais ne limiter que les ENVOIS, pas les abonnements lus : aucun appareil oublié.
  const appareils = await db.from('dcop_push_abonnements').select('*').in('user_id', actifs).order('cree_le');
  if (appareils.error) return reponse({ error: 'Lecture des appareils impossible.' }, 503);
  let envoyes = 0; let erreurs = 0; let passages = 0;
  for (const appareil of (appareils.data ?? []) as Appareil[]) {
    if (passages >= PUSH_PLAFOND) break;
    const receipts = await db.from('convention_push_envois').select('*').eq('abonnement_id', appareil.id).in('convention_id', dues.map(({ c }) => c.id));
    if (receipts.error) { erreurs++; break; }
    const quittances = new Map((receipts.data as QuittancePush[]).map((r) => [cleEvenementPush(r.convention_id, r.moment_evenement), r]));
    const candidates = dues.filter(({ c, evenement }) => pushPeutReessayer(quittances.get(cleEvenementPush(c.id, evenement.cle)), now)).slice(0, 100);
    if (!candidates.length) continue;
    const ticket = crypto.randomUUID();
    const reserve = await db.rpc('dcop_reserver_push', { p_appareil: appareil.id, p_ticket: ticket, p_evenements: candidates.map(({ c, evenement }) => ({ id: c.id, moment: evenement.cle })) });
    if (reserve.error) { erreurs++; break; }
    const claims = (reserve.data ?? []) as { convention_id: string; moment_evenement: string }[];
    if (!claims.length) continue;
    passages++;
    // Relecture juste avant envoi : un arrêt/report ou une suspension annule l'ancien envoi.
    const [role, fresh] = await Promise.all([
      db.from('dcop_roles').select('role,actif').eq('user_id', appareil.user_id).maybeSingle(),
      db.from('conventions').select('*').in('id', claims.map((r) => r.convention_id)),
    ]);
    if (role.error || fresh.error) { erreurs++; continue; }
    if (!compteRecoitPush(role.data)) continue;
    const valides = ((fresh.data ?? []) as Convention[]).filter((c) => {
      const ev = evenementPushDu(c, new Date());
      return ev && claims.some((r) => r.convention_id === c.id && new Date(r.moment_evenement).toISOString() === ev.cle);
    });
    if (!valides.length) continue;
    const status = await envoyer(appareil, { title: 'DCOP — veille des conventions', body: `${valides.length} alerte${valides.length > 1 ? 's' : ''} à consulter dans votre espace privé.`, tag: 'dcop-alertes', url: lienConventionPush(valides.length === 1 ? valides[0]?.id : undefined), test: false });
    const succes = status !== null && status >= 200 && status < 300;
    const erreur = echecPush(status);
    if (erreur.retirer) {
      const retrait = await db.from('dcop_push_abonnements').delete().eq('id', appareil.id);
      if (retrait.error) erreurs++;
      continue;
    }
    const ids = valides.map((c) => c.id);
    const sauvegarde = await db.from('convention_push_envois').update({ statut: succes ? 'envoye' : 'echec', definitif: !succes && !erreur.temporaire, motif_erreur: succes ? null : erreur.motif, prochaine_tentative: succes ? null : new Date(Date.now() + PUSH_DELAI_REPRISE_MS).toISOString(), envoye_le: new Date().toISOString() }).eq('abonnement_id', appareil.id).eq('reservation_id', ticket).in('convention_id', ids);
    if (sauvegarde.error || !succes) erreurs++;
    else { envoyes++; await db.from('dcop_push_abonnements').update({ dernier_envoi_le: new Date().toISOString() }).eq('id', appareil.id); }
  }
  return reponse({ envoyes, erreurs }, erreurs ? (envoyes ? 207 : 503) : 200);
}

export const Route = createFileRoute('/api/public/push')({ server: { handlers: {
  GET: ({ request }) => traiter(request).catch(() => reponse({ error: 'Notifications momentanément indisponibles.' }, 503)),
  POST: ({ request }) => traiter(request).catch(() => reponse({ error: 'Notifications momentanément indisponibles.' }, 503)),
} } });
