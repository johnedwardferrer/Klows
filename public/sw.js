// Klows service worker (Step 15b). It does exactly two things: show a push alert, and open
// the alert's page when it is tapped. No offline caching, no fetch handler: every page
// still comes from the network as before.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Only pages of this site ("/orders/1001", never another site). Anything else opens Home.
function safePath(link) {
  try {
    const raw = String(link || "/");
    if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return "/";
    const url = new URL(raw, self.location.origin);
    if (url.origin !== self.location.origin) return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}

// Safari (iPhone, Mac) must show an alert for every push, or it stops sending them.
function mustAlwaysShow() {
  const ua = self.navigator.userAgent || "";
  return /iPhone|iPad|Macintosh/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua);
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title : "Klows";
  const body = typeof data.body === "string" ? data.body : "";
  const tag = typeof data.tag === "string" && data.tag ? data.tag : undefined;
  const link = safePath(data.link);

  event.waitUntil(
    (async () => {
      // Klows is open and in front: the in-app toast already shows it.
      if (!mustAlwaysShow()) {
        const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        if (open.some((c) => c.visibilityState === "visible" && c.focused)) return;
      }
      await self.registration.showNotification(title, {
        body,
        tag,
        renotify: Boolean(tag),
        icon: "/icons/icon-192.png",
        badge: "/icons/badge-96.png",
        data: { link },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = safePath(event.notification.data && event.notification.data.link);
  const url = new URL(link, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const tab = open.find((c) => new URL(c.url).origin === self.location.origin);
      if (tab) {
        try {
          const moved = "navigate" in tab ? await tab.navigate(url) : null;
          if (moved) {
            await moved.focus();
            return;
          }
        } catch {
          // Not controlled by this worker yet: open a new window below.
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
