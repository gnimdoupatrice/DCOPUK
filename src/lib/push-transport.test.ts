import { describe, expect, it } from 'vitest';
import { buildPushPayload } from '@block65/webcrypto-web-push';

const encoder = new TextEncoder();
function base64url(bytes: ArrayBuffer | Uint8Array): string {
  return Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString('base64url');
}

describe('transport Web Push RFC 8291 / 8292', () => {
  it('chiffre avec aes128gcm et signe pour le relais du terminal sans exposer le message', async () => {
    // Clés éphémères de test, jamais des clés de production.
    const vapidPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const jwk = await crypto.subtle.exportKey('jwk', vapidPair.privateKey);
    if (!jwk.d) throw new Error('Clé éphémère indisponible');
    const publicKey = base64url(await crypto.subtle.exportKey('raw', vapidPair.publicKey));
    const subscriptionPair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const message = 'Notification DCOP de test';
    const payload = await buildPushPayload({ data: message, options: { ttl: 300, topic: 'dcop-alertes', urgency: 'normal' } }, {
      endpoint: 'https://web.push.apple.com/test', expirationTime: null,
      keys: { p256dh: base64url(await crypto.subtle.exportKey('raw', subscriptionPair.publicKey)), auth: base64url(crypto.getRandomValues(new Uint8Array(16))) },
    }, { publicKey, privateKey: jwk.d, subject: 'mailto:test@example.org' });
    const request = new Request('https://web.push.apple.com/test', payload);
    expect(request.method).toBe('POST');
    expect(request.headers.get('content-encoding')).toBe('aes128gcm');
    expect(request.headers.get('ttl')).toBe('300');
    const body = await request.arrayBuffer();
    expect(body.byteLength).toBeGreaterThan(100);
    expect(new TextDecoder().decode(body)).not.toContain(message);
    const authorization = request.headers.get('authorization') ?? '';
    const token = /^vapid t=([^,]+),\s*k=/.exec(authorization)?.[1];
    if (!token) throw new Error('Signature VAPID absente');
    const [header, claims, signature] = token.split('.');
    if (!header || !claims || !signature) throw new Error('Jeton de test invalide');
    const decoded = JSON.parse(Buffer.from(claims, 'base64url').toString()) as { aud: string; sub: string; exp: number };
    expect(decoded.aud).toBe('https://web.push.apple.com');
    expect(decoded.sub).toBe('mailto:test@example.org');
    expect(decoded.exp).toBeGreaterThan(Date.now() / 1000);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vapidPair.publicKey,
      Buffer.from(signature, 'base64url'), encoder.encode(`${header}.${claims}`))).toBe(true);
  });
});