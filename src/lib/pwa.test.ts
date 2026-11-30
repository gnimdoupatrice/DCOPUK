import { afterEach, describe, expect, it, vi } from 'vitest';
import { obtenirServiceWorkerPush } from './pwa';

function environnement(worker?: EventTarget & { state: string; scriptURL: string }) {
  const registration = { active: worker ?? null, installing: null, waiting: null };
  const register = vi.fn().mockResolvedValue(registration);
  const unregister = vi.fn().mockResolvedValue(true);
  const serviceWorker = { register, getRegistrations: vi.fn().mockResolvedValue([{ active: { scriptURL: 'https://dcopuk.vercel.app/push-sw.js' }, unregister }]) };
  const fenetre = { location: { hostname: 'dcopuk.vercel.app', search: '' }, self: {}, top: {}, setTimeout, clearTimeout };
  fenetre.top = fenetre.self;
  vi.stubGlobal('window', fenetre);
  vi.stubGlobal('navigator', { serviceWorker });
  vi.stubEnv('PROD', true);
  return { registration, register, unregister, fenetre };
}

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

describe('activation directe du worker Push', () => {
  it('enregistre push-sw.js à la portée racine sans attendre navigator.ready', async () => {
    const worker = Object.assign(new EventTarget(), { state: 'activated', scriptURL: 'https://dcopuk.vercel.app/push-sw.js' });
    const { register, registration } = environnement(worker);
    expect(await obtenirServiceWorkerPush()).toBe(registration);
    expect(register).toHaveBeenCalledWith('/push-sw.js', { scope: '/', updateViaCache: 'none' });
  });
  it('attend le nouveau worker même quand l’ancien sw.js est encore actif', async () => {
    const ancien = Object.assign(new EventTarget(), { state: 'activated', scriptURL: 'https://dcopuk.vercel.app/sw.js' });
    const { registration, register } = environnement(ancien);
    const nouveau = Object.assign(new EventTarget(), { state: 'installing', scriptURL: 'https://dcopuk.vercel.app/push-sw.js' });
    register.mockResolvedValue({ ...registration, installing: nouveau });
    let termine = false;
    const attente = obtenirServiceWorkerPush().then(() => { termine = true; });
    await Promise.resolve();
    expect(termine).toBe(false);
    nouveau.state = 'activated';
    nouveau.dispatchEvent(new Event('statechange'));
    await attente;
    expect(termine).toBe(true);
  });
  it('remonte l’échec d’enregistrement au bouton Activer', async () => {
    const { register } = environnement();
    register.mockRejectedValue(new Error('404'));
    await expect(obtenirServiceWorkerPush()).rejects.toThrow('/push-sw.js');
  });
  it('borne l’attente quand l’installation ne termine pas', async () => {
    vi.useFakeTimers();
    const { register } = environnement();
    const worker = Object.assign(new EventTarget(), { state: 'installing', scriptURL: 'https://dcopuk.vercel.app/push-sw.js' });
    register.mockResolvedValue({ active: null, installing: worker, waiting: null });
    const assertion = expect(obtenirServiceWorkerPush()).rejects.toThrow('prend trop de temps');
    await vi.advanceTimersByTimeAsync(8000);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });
  it('refuse l’aperçu et retire uniquement les workers de l’application', async () => {
    const { fenetre, register, unregister } = environnement();
    fenetre.location.hostname = 'id-preview--dcop.lovable.app';
    await expect(obtenirServiceWorkerPush()).rejects.toThrow('site publié');
    expect(register).not.toHaveBeenCalled();
    expect(unregister).toHaveBeenCalledOnce();
  });
});