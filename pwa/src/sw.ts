/// <reference lib="webworker" />
import { clientsClaim } from "workbox-core";
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { StaleWhileRevalidate } from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";
import { CacheableResponsePlugin } from "workbox-cacheable-response";
import { isBrandingAsset } from "./lib/branding-assets";

declare let self: ServiceWorkerGlobalScope;

// Une nouvelle version attend l'accord de l'utilisateur (bandeau « Mettre à jour ») pour ne jamais
// recharger l'écran au milieu d'une saisie. Exception : les versions installées avant ce bandeau ne
// savent pas le demander ; sans activation immédiate elles resteraient bloquées sur l'ancien build.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.has("update-prompt").then((canPrompt) => (canPrompt ? undefined : self.skipWaiting())),
  );
});
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") void self.skipWaiting();
});
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(
  new NavigationRoute(createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/api\//, /^\/socket\.io/],
  }),
);

registerRoute(
  ({ url }) => isBrandingAsset(url.pathname),
  new StaleWhileRevalidate({
    cacheName: "alterra-branding",
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 16, maxAgeSeconds: 30 * 24 * 60 * 60 }),
    ],
  }),
);

self.addEventListener("push", (event) => {
  // Le serveur envoie toujours un titre ; ce repli ne porte volontairement aucun nom de marque en dur.
  let title = "Notification";
  let body = "Nouvelle notification";
  let data: Record<string, unknown> = {};

  try {
    const raw = event.data?.json() as {
      title?: string;
      body?: string;
      data?: Record<string, unknown>;
    };
    if (raw?.title) title = raw.title;
    if (raw?.body) body = raw.body;
    if (raw?.data) data = raw.data;
  } catch {
    const text = event.data?.text();
    if (text) body = text;
  }

  const href =
    typeof data.href === "string"
      ? data.href
      : typeof data.notificationId === "string"
        ? "/notifications"
        : "/notifications";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      data: { ...data, href },
      icon: "/icons/icon-192.svg",
      badge: "/icons/icon-192.svg",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const href =
    typeof event.notification.data?.href === "string"
      ? event.notification.data.href
      : "/notifications";
  const url = new URL(href, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client) {
            await (client as WindowClient).navigate(url);
          }
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
