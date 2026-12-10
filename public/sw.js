// Coltasi service worker
//
// Goal: the installed app always opens, even with no connection, showing the
// last-synced version of each screen.
//
// Strategy:
// - Same-origin static assets (hashed /_next/static/*, /icons/*, /brand/*,
//   fonts, manifest, favicons) are cache-first with a background refresh.
// - Opening one of the main tabs (FAST_PATHS) is stale-while-revalidate: the
//   last saved copy shows instantly, a fresh copy is fetched in the background
//   and saved, and once the page is up the app is told to refresh its data
//   (client sends {type: "ready"}, worker answers {type: "refresh"}). This hides
//   Vercel cold starts. Other pages (workout session, forms) stay network-first
//   so they never start from old data.
// - Other page navigations (HTML) are network-first. Every successful page load is
//   saved under a normalized address (query string stripped, so the PWA's
//   launch URL "/?source=pwa" and "/" share one entry). With no connection,
//   or if the network hangs past NAV_TIMEOUT_MS while a cached copy exists,
//   the cached copy is served instead.
// - The app asks the worker to "warm" the main tabs after sign-in (message
//   {type: "warm"}), so Overview / Train / Progress / Coach are available
//   offline even if they weren't opened recently. Warming also caches the JS
//   and CSS each page needs, so cached pages are fully interactive.
// - Supabase, server actions (POST) and anything cross-origin are left alone:
//   writes always go to the network and fail visibly when offline.
// - In-app tab switches fetch RSC data rather than full pages. Those aren't
//   cached; when one fails offline, Next.js falls back to a full page load,
//   which this worker then serves from the page cache.
//
// - An open workout (/train/session/<id>) is never served from the page cache: an old copy would
//   hide sets logged since. With no signal (or a connection that hangs), the worker sends you to
//   /train/live?id=<id> instead, which draws the workout from the copy the app keeps on the phone
//   (IndexedDB, with every set logged offline). Changes made offline are sent by the app itself
//   (the offline outbox, POST /api/sync), not by this worker.
//
// Food works the same way: /food/add and /food/add/drink fall back to /food/live, which is drawn
// from the phone's own copy.
//
// So do the morning check-in, Mind, sleep, steps and weigh-in screens (/log/live). Their saved pages
// are never shown: an old one would carry an old date.
//
// Bump CACHE_VERSION whenever this file's caching behavior changes, so old
// caches get cleaned up on activate.
const CACHE_VERSION = "v12";
const STATIC_CACHE = `coltasi-static-${CACHE_VERSION}`;
const PAGE_CACHE = `coltasi-pages-${CACHE_VERSION}`;
const OFFLINE_URL = "/offline.html";
const NAV_TIMEOUT_MS = 6000;
const FAST_PATHS = ["/", "/train", "/train/live", "/train/history", "/progress", "/progress/lifting", "/coach", "/food", "/food/live", "/log/live"];
// Windows that were shown a saved copy and should refresh once they're up.
const staleClients = new Set();
// When a saved copy is from an older release, the app reloads to pick up the new one. If the
// same screen is opened again within this window, skip the saved copy and go to the network,
// so a saved copy from an old release can never cause a reload loop.
const RELOAD_GUARD_MS = 30000;
const lastStale = new Map();
const WARM_PATHS = ["/", "/train", "/train/live", "/train/choose", "/train/history", "/food", "/food/live", "/progress", "/progress/lifting", "/coach", "/log/live", "/settings"];
const WARM_MIN_INTERVAL_MS = 6 * 60 * 60 * 1000;
// Last-warm time, kept in STATIC_CACHE because the worker's memory is lost
// whenever Android stops it.
const WARM_STAMP_KEY = "/__warm-stamp";

const PRECACHE_URLS = [OFFLINE_URL, "/manifest.json", "/brand/coltasi-bird.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE && key !== PAGE_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/brand/") ||
    url.pathname.startsWith("/fonts/") ||
    url.pathname === "/manifest.json" ||
    url.pathname === "/favicon.svg" ||
    url.pathname === "/favicon-32.png" ||
    url.pathname === "/favicon.ico" ||
    url.pathname === "/apple-touch-icon.png"
  );
}

// One cache entry per screen, whatever query string it was opened with.
function pageKey(url) {
  const u = new URL(url);
  let path = u.pathname;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return `${u.origin}${path}`;
}

// Only cache real app pages: a direct 200, not a redirect (e.g. bounced to the
// login screen). Redirected responses also can't be replayed for navigations.
function isCacheablePage(response) {
  if (!response || !response.ok || response.redirected || response.type === "opaqueredirect") return false;
  const type = response.headers.get("content-type") || "";
  return type.includes("text/html");
}

// An open workout's page: /train/session/<id> (not its edit screens).
const LIVE_SESSION = /^\/train\/session\/([0-9a-f-]{36})\/?$/i;
const LIVE_TIMEOUT_MS = 8000;

async function cachePage(url, response) {
  const path = new URL(url).pathname;
  if (path.startsWith("/train/session/")) return;
  if (path.startsWith("/login") || path.startsWith("/signup") || path.startsWith("/auth")) return;
  const cache = await caches.open(PAGE_CACHE);
  await cache.put(pageKey(url), response);
}

async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreVary: true });
  if (cached) {
    fetch(request)
      .then((response) => {
        if (response.ok) {
          caches.open(STATIC_CACHE).then((cache) => cache.put(request, response));
        }
      })
      .catch(() => {});
    return cached;
  }
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(STATIC_CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

async function cachedPage(url) {
  const cache = await caches.open(PAGE_CACHE);
  return cache.match(pageKey(url), { ignoreSearch: true, ignoreVary: true });
}

function isFastPath(url) {
  let path = new URL(url).pathname;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return FAST_PATHS.includes(path);
}

async function staleWhileRevalidateNavigation(event) {
  const { request } = event;
  const key = pageKey(request.url);
  const last = lastStale.get(key) || 0;
  if (Date.now() - last < RELOAD_GUARD_MS) return networkFirstNavigation(event);
  const cached = await cachedPage(request.url);
  if (!cached) return networkFirstNavigation(event);
  lastStale.set(key, Date.now());
  if (event.resultingClientId) staleClients.add(event.resultingClientId);
  event.waitUntil(
    fetch(request)
      .then((response) => (isCacheablePage(response) ? cachePage(request.url, response) : null))
      .catch(() => {})
  );
  return cached;
}

async function networkFirstNavigation(event) {
  const { request } = event;
  const cached = await cachedPage(request.url);

  const network = fetch(request).then((response) => {
    if (isCacheablePage(response)) {
      event.waitUntil(cachePage(request.url, response.clone()));
    }
    return response;
  });

  try {
    if (!cached) return await network;
    // A cached copy exists: don't let a hanging connection (weak signal)
    // keep the app on a blank screen.
    const timeout = new Promise((resolve) => setTimeout(() => resolve(null), NAV_TIMEOUT_MS));
    const winner = await Promise.race([network, timeout]);
    if (winner) return winner;
    network.catch(() => {});
    return cached;
  } catch (err) {
    if (cached) return cached;
    const offline = await caches.match(OFFLINE_URL);
    if (offline) return offline;
    throw err;
  }
}

// The workout page with signal; the phone's copy of the workout (/train/live) without it.
async function liveSessionNavigation(event, id) {
  const fallback = () => Response.redirect(new URL(`/train/live?id=${id}`, self.location.origin).href, 302);
  const network = fetch(event.request);
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), LIVE_TIMEOUT_MS));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
    network.catch(() => {});
    return fallback();
  } catch {
    return fallback();
  }
}

// Add food and Add a drink with signal; the phone's copy (/food/live) without it.
const FOOD_ADD = /^\/food\/add(\/drink)?\/?$/;

async function foodAddNavigation(event, url, drink) {
  const q = new URLSearchParams({ view: drink ? "drink" : "add" });
  const day = url.searchParams.get("day");
  if (day) q.set("day", day);
  const fallback = () => Response.redirect(new URL(`/food/live?${q}`, self.location.origin).href, 302);
  const network = fetch(event.request);
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), NAV_TIMEOUT_MS));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
    network.catch(() => {});
    return fallback();
  } catch {
    return fallback();
  }
}

// Check-ins, Mind, sleep, steps and weigh-ins with signal; the phone's copy (/log/live) without it.
const LOG_VIEWS = { "/checkin": "morning", "/mind": "mind", "/mind/checkin": "checkin", "/mind/stack": "stack", "/sleep": "sleep", "/steps": "steps", "/progress/body": "weigh" };
const STACK_ITEM = /^\/mind\/stack\/(new|[0-9a-f-]{36})$/i;

function logView(url) {
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/$/, "") : url.pathname;
  const item = path.match(STACK_ITEM);
  const view = item ? "item" : LOG_VIEWS[path];
  if (!view) return null;
  const q = new URLSearchParams({ view });
  if (item) q.set("id", item[1]);
  if (url.searchParams.get("support") === "1") q.set("support", "1");
  return `/log/live?${q}`;
}

async function phoneNavigation(event, to) {
  const fallback = () => Response.redirect(new URL(to, self.location.origin).href, 302);
  const network = fetch(event.request);
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), LIVE_TIMEOUT_MS));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
    network.catch(() => {});
    return fallback();
  } catch {
    return fallback();
  }
}

// Fetch the main screens plus the JS/CSS they reference, so they open offline.
async function warm() {
  const now = Date.now();
  const cache = await caches.open(STATIC_CACHE);
  const stamp = await cache.match(WARM_STAMP_KEY);
  const lastWarm = stamp ? Number(await stamp.text()) || 0 : 0;
  if (now - lastWarm < WARM_MIN_INTERVAL_MS) return;
  await cache.put(WARM_STAMP_KEY, new Response(String(now)));

  let saved = 0;
  const assets = new Set();
  await Promise.all(
    WARM_PATHS.map(async (path) => {
      try {
        const url = new URL(path, self.location.origin).href;
        const response = await fetch(url, { credentials: "same-origin", redirect: "follow" });
        if (!isCacheablePage(response)) return;
        const html = await response.clone().text();
        for (const m of html.matchAll(/["'(](\/_next\/static\/[^"')\s\\]+)/g)) assets.add(m[1]);
        await cachePage(url, response);
        saved++;
      } catch {
        // Offline or failed: try again next time.
      }
    })
  );

  // Nothing saved (offline or signed out): don't block the next try for 6 hours.
  if (saved === 0) await cache.delete(WARM_STAMP_KEY);

  await Promise.all(
    [...assets].map(async (path) => {
      try {
        if (await cache.match(path)) return;
        const response = await fetch(path);
        if (response.ok) await cache.put(path, response);
      } catch {}
    })
  );
}

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "warm") {
    event.waitUntil(warm());
  }
  if (event.data && event.data.type === "ready" && event.source && staleClients.has(event.source.id)) {
    staleClients.delete(event.source.id);
    event.source.postMessage({ type: "refresh" });
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    const live = url.pathname.match(LIVE_SESSION);
    if (live) {
      event.respondWith(liveSessionNavigation(event, live[1]));
      return;
    }
    const food = url.pathname.match(FOOD_ADD);
    if (food) {
      event.respondWith(foodAddNavigation(event, url, !!food[1]));
      return;
    }
    const log = logView(url);
    if (log) {
      event.respondWith(phoneNavigation(event, log));
      return;
    }
    event.respondWith(isFastPath(request.url) ? staleWhileRevalidateNavigation(event) : networkFirstNavigation(event));
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(cacheFirst(request));
  }
});

// Push reminders (daily sleep log, weekly weigh-in). Payload: {title, body, url, tag}.
// No icon: Android already shows the app icon on the left; an icon here adds a second, framed bird on the right.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {}
  event.waitUntil(
    self.registration.showNotification(data.title || "Coltasi Fit", {
      body: data.body || "",
      tag: data.tag,
      data: { url: data.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) {
          if ("navigate" in c) c.navigate(target).catch(() => {});
          return c.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});

// Chrome can replace a phone's push address at any time. Save the new one so reminders keep arriving.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const key = event.oldSubscription && event.oldSubscription.options && event.oldSubscription.options.applicationServerKey;
      const sub = event.newSubscription || (key ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : null);
      if (!sub) return;
      const j = sub.toJSON();
      await fetch("/api/push/resubscribe", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint, p256dh: j.keys && j.keys.p256dh, auth: j.keys && j.keys.auth, oldEndpoint: event.oldSubscription && event.oldSubscription.endpoint }),
      });
    })().catch(() => {})
  );
});
