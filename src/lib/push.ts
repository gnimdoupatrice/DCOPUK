import { supabase } from './supabase';
import { contextePwaRefuse } from './pwa-contexte';

export type AppareilPush = { id: string; appareil: string; endpoint: string; cree_le: string; dernier_envoi_le: string | null };

export function supportPush(): 'compatible' | 'ios-installation' | 'indisponible' | 'apercu' {
  if (contextePwaRefuse(import.meta.env.PROD, window.location.hostname, window.self !== window.top, window.location.search)) return 'apercu';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios && !window.matchMedia('(display-mode: standalone)').matches && !(navigator as Navigator & { standalone?: boolean }).standalone) return 'ios-installation';
  return window.isSecureContext && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window ? 'compatible' : 'indisponible';
}

export function clePushOctets(cle: string): Uint8Array<ArrayBuffer> {
  const texte = atob(cle.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(cle.length / 4) * 4, '='));
  return Uint8Array.from(texte, (c) => c.charCodeAt(0));
}

export async function appelerPush(body?: { action: 'test'; abonnementId: string }) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Reconnectez-vous pour gérer les notifications.');
  const res = await fetch('/api/public/push', {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${data.session.access_token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await res.json().catch(() => ({})) as { publicKey?: string; error?: string; envoyes?: number };
  if (!res.ok) throw new Error(result.error ?? 'Les notifications ne sont pas encore configurées.');
  return result;
}

export async function servicePush(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.getRegistration('/');
  if (registration?.active) return registration;
  // Ne jamais laisser l’écran en attente infinie lorsque le SW n’est pas disponible.
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('L’application se prépare. Rechargez la page puis réessayez.')), 8000)),
  ]);
}

export function nomAppareilPush(): string {
  const ua = navigator.userAgent;
  const navigateur = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : 'Safari';
  const systeme = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'ordinateur';
  return `${navigateur} sur ${systeme}`;
}
