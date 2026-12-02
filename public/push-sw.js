// Worker de notifications DCOP, enregistré directement ; aucun cache de pages privées.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data ? event.data.text() : "" }; }
  event.waitUntil(
    self.registration.showNotification(d.title || "Alerte DCOP", {
      body: d.body || "",
      tag: d.tag || "dcop",
      renotify: true,
      silent: false,
      vibrate: [200, 100, 200],
      requireInteraction: !d.test,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: d.url || "/service-prive" },
      actions: [{ action: "consulter", title: "Consulter" }],
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Le payload ne doit jamais pouvoir ouvrir un site externe ou une autre section.
  let cible;
  try { cible = new URL(event.notification.data?.url || "/service-prive", self.location.origin); }
  catch { cible = new URL("/service-prive", self.location.origin); }
  const url = cible.origin === self.location.origin && cible.pathname === "/service-prive"
    ? cible.href : new URL("/service-prive", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const f of fenetres) {
        if (new URL(f.url).origin === self.location.origin && "focus" in f) {
          await f.focus();
          if ("navigate" in f) await f.navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
