import { useEffect, useState } from 'react';
import { Bell, BellOff, Send, Smartphone, Trash2, RefreshCw, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';
import { appelerPush, clePushOctets, nomAppareilPush, servicePush, supportPush, type AppareilPush } from '@/lib/push';
import { compteRecoitPush } from '@/lib/push-regles';

export function PushNotifications() {
  const [support, setSupport] = useState<ReturnType<typeof supportPush> | null>(null);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [appareils, setAppareils] = useState<AppareilPush[]>([]);
  const [courant, setCourant] = useState<string | null>(null);
  const [actif, setActif] = useState(false);
  const [config, setConfig] = useState<string | null>(null);
  const [nom, setNom] = useState('');
  const [busy, setBusy] = useState(true);
  const [ouvert, setOuvert] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function charger() {
    const compat = supportPush();
    setSupport(compat);
    setPermission('Notification' in window ? Notification.permission : 'default');
    setNom((n) => n || nomAppareilPush());
    const { data: u, error: errUser } = await supabase.auth.getUser();
    if (errUser || !u.user) throw new Error('Reconnectez-vous pour gérer vos appareils.');
    const [roles, liste] = await Promise.all([
      supabase.from('dcop_roles').select('role,actif').eq('user_id', u.user.id).maybeSingle(),
      supabase.from('dcop_push_abonnements').select('id,appareil,endpoint,cree_le,dernier_envoi_le').eq('user_id', u.user.id).order('cree_le', { ascending: false }),
    ]);
    setActif(!roles.error && compteRecoitPush(roles.data));
    if (liste.error) throw new Error('La gestion des appareils attend l’installation du script de notifications.');
    const rows = (liste.data ?? []) as AppareilPush[];
    setAppareils(rows);
    if (compat === 'compatible') {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = await reg?.pushManager.getSubscription();
      setCourant(rows.find((a) => a.endpoint === sub?.endpoint)?.id ?? null);
      const c = await appelerPush();
      setConfig(c.publicKey ?? null);
    }
  }
  useEffect(() => {
    let vivant = true;
    const refresh = async () => {
      if (!vivant) return;
      try { await charger(); } catch (e) { if (vivant) setError(e instanceof Error ? e.message : 'Lecture impossible.'); }
      finally { if (vivant) setBusy(false); }
    };
    void refresh();
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(refresh, 60000);
    return () => { vivant = false; document.removeEventListener('visibilitychange', onVisible); window.clearInterval(interval); };
  }, []);

  async function operation(f: () => Promise<void>) {
    setBusy(true); setError(null); setMessage(null);
    try { await f(); await charger(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Action impossible, veuillez réessayer.'); }
    finally { setBusy(false); }
  }
  async function activer() {
    // L’appel se fait immédiatement dans le clic : nécessaire pour Safari iOS.
    const autorisation = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    setPermission(autorisation);
    if (autorisation !== 'granted') throw new Error('Notifications refusées. Autorisez-les dans les réglages de votre navigateur.');
    if (!config) throw new Error('Les clés de notification ne sont pas encore configurées.');
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) throw new Error('Connexion requise.');
    const reg = await servicePush();
    let sub = await reg.pushManager.getSubscription();
    // Une souscription navigateur n’a qu’un seul compte propriétaire.
    // Changement de compte ou de clés : invalider l’ancien endpoint plutôt que le réattribuer.
    if (sub) {
      const key = sub.options.applicationServerKey;
      const identique = key && Array.from(new Uint8Array(key)).join(',') === Array.from(clePushOctets(config)).join(',');
      const propre = appareils.some((a) => a.endpoint === sub?.endpoint);
      if (!identique || !propre) {
        if (!await sub.unsubscribe()) throw new Error('L’ancien abonnement n’a pas pu être retiré. Réessayez.');
        sub = null;
      }
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clePushOctets(config) });
    const j = sub.toJSON();
    if (!j.keys?.['p256dh'] || !j.keys['auth']) throw new Error('Les clés de cet appareil sont indisponibles.');
    const { error: err } = await supabase.from('dcop_push_abonnements').upsert({ user_id: user.user.id, endpoint: sub.endpoint, p256dh: j.keys['p256dh'], auth: j.keys['auth'], appareil: nom.trim() || nomAppareilPush() }, { onConflict: 'endpoint' });
    if (err) {
      await sub.unsubscribe();
      throw new Error('L’appareil n’a pas été enregistré. Vérifiez l’activation de votre compte et le script de notifications.');
    }
    setMessage('Notifications activées sur cet appareil.');
  }
  async function retirer(a: AppareilPush) {
    if (!window.confirm(`Retirer « ${a.appareil} » des notifications ?`)) return;
    await operation(async () => {
      if (a.id === courant && support === 'compatible') {
        const reg = await servicePush();
        const sub = await reg.pushManager.getSubscription();
        if (sub && !await sub.unsubscribe()) throw new Error('La désactivation n’a pas abouti. Réessayez.');
      }
      const { error: err } = await supabase.from('dcop_push_abonnements').delete().eq('id', a.id);
      if (err) throw new Error('Le retrait de l’appareil n’a pas été confirmé. Réessayez.');
      setMessage('Appareil retiré des notifications.');
    });
  }
  const actuel = appareils.find((a) => a.id === courant);
  const statut = support === null ? 'Vérification…' : support === 'apercu' ? 'Indisponibles dans cet aperçu' : support === 'ios-installation' ? 'Installation requise sur iPhone / iPad' : support === 'indisponible' ? 'Navigateur non compatible' : !actif ? 'Compte non activé' : permission === 'denied' ? 'Bloquées par le navigateur' : courant && permission === 'granted' ? 'Activées sur cet appareil' : 'Désactivées sur cet appareil';
  return (
    <section aria-labelledby="push-titre" className="dcop-private min-w-0 border-y border-border py-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-[1_1_16rem] items-center gap-3">
          <Bell className="h-5 w-5 shrink-0 text-uk-blue" />
          <div className="min-w-0"><h2 id="push-titre" className="font-semibold text-uk-blue">Notifications des appareils</h2><p className="text-sm text-muted-foreground" role="status">{statut}</p></div>
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          {actuel ? <Button variant="outline" disabled={busy} onClick={() => void retirer(actuel)}><BellOff /> Désactiver</Button> : <Button disabled={busy || !actif || !config || support !== 'compatible' || permission === 'denied'} onClick={() => void operation(activer)}><Bell /> Activer</Button>}
          <Button variant="outline" disabled={busy || !actif || !actuel || support !== 'compatible' || permission !== 'granted'} onClick={() => void operation(async () => {
            if (!actuel) return;
            await appelerPush({ action: 'test', abonnementId: actuel.id });
            setMessage('Test envoyé. Vérifiez les notifications de cet appareil.');
          })}><Send /> Tester</Button>
          <Button className="h-auto min-h-9" variant="ghost" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}><Smartphone /> Mes appareils ({appareils.length}) <ChevronDown /></Button>
          <Button variant="ghost" size="icon" title="Actualiser les appareils" aria-label="Actualiser les appareils" disabled={busy} onClick={() => void operation(charger)}><RefreshCw className={busy ? 'animate-spin' : ''} /></Button>
        </div>
      </div>
      {support === 'ios-installation' && <p className="mt-3 text-sm text-muted-foreground">Sur iPhone ou iPad (iOS 16.4 minimum), ajoutez ce site à l’écran d’accueil puis ouvrez-le depuis son icône.</p>}
      {permission === 'denied' && <p className="mt-3 text-sm text-muted-foreground">Autorisez les notifications dans les réglages du navigateur, puis actualisez les appareils.</p>}
      {message && <p className="mt-3 text-sm text-uk-green" role="status">{message}</p>}
      {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
      {ouvert && <div className="mt-4 border-t border-border pt-4">
        {!actuel && <label className="mb-3 block max-w-sm text-sm text-foreground">Nom de cet appareil<input value={nom} maxLength={80} onChange={(e) => setNom(e.target.value)} className="mt-1 min-w-0 w-full rounded-md border border-input bg-background px-3 py-2 text-foreground" /></label>}
        {!appareils.length ? <p className="text-sm text-muted-foreground">Aucun appareil enregistré.</p> : <ul className="divide-y divide-border">
          {appareils.map((a) => <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"><div className="min-w-0"><p className="break-words text-sm font-medium text-foreground">{a.appareil}{a.id === courant && <span className="ml-2 text-xs text-uk-green">Cet appareil</span>}</p><p className="text-xs text-muted-foreground">Ajouté le {new Date(a.cree_le).toLocaleDateString('fr-FR')}{a.dernier_envoi_le && ` · Dernier envoi le ${new Date(a.dernier_envoi_le).toLocaleString('fr-FR', { timeZone: 'Africa/Lome', dateStyle: 'short', timeStyle: 'short' })}`}</p></div><Button variant="ghost" size="icon" title={`Retirer ${a.appareil}`} aria-label={`Retirer ${a.appareil}`} disabled={busy} onClick={() => void retirer(a)}><Trash2 className="text-destructive" /></Button></li>)}
        </ul>}
        <p className="mt-3 text-xs text-muted-foreground">Sur un poste partagé, désactivez les notifications avant de quitter votre compte.</p>
      </div>}
    </section>
  );
}
