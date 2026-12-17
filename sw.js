// A versioned public offline shell. Never cache another app's paths or workspace data.
const scope = new URL(self.registration.scope);
const prefix = "sdggold-web-v9:" + encodeURIComponent(scope.href) + ':';
const current = prefix + 'SOMNIEL_SHELL_BUILD-camera-20261217';
const index = new URL('./index.html', scope).href;
const files = ["./", "./index.html", "./styles.css", "./graph-tracks.css", "./graph-layout.js", "./layout-controls.css", "./tree-gestures.js", "./architect.css", "./settings.css", "./app.js", "./study-engine.js", "./progress-sync.js", "./somniel-login.js", "./course-package.js", "./architect-store.js", "./course-cloud.js", "./studio-copy-kit.js", "./course-studio.js", "./settings-reference.js", "./settings-ui.js", "./settings-panel.html", "./architect-panel.html", "./CHATGPT_COURSE_TEMPLATE.md", "./EXAMPLE_COMPLETE_COURSE.json", "./EXAMPLE_BATCH_B001.jsonl", "./EXAMPLE_BATCH_B002.jsonl", "./EXAMPLE_BATCH_B003.jsonl", "./COURSE_PACKAGE_SCHEMA.json", "./icon.svg", "./manifest.webmanifest"].map(name => new URL(name, scope).href);
const staticPaths = new Set(files);
self.addEventListener('install', event => {
  // Activate immediately: the live web app must never serve a stale shell
  // or show an update prompt. New deploys take over on the next load.
  self.skipWaiting();
  event.waitUntil(caches.open(current).then(cache => cache.addAll(files)));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(name => name.startsWith(prefix) && name !== current)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const bare = url.origin + url.pathname;
  const publicAsset = staticPaths.has(bare);
  const view = request.mode === 'navigate' && [index, scope.href].includes(url.origin + url.pathname);
  if (!publicAsset && !view) return;
  event.respondWith((async () => {
    const cache = await caches.open(current);
    try {
      const response = await fetch(request, { cache: 'no-cache' });
      if (publicAsset && response.ok && response.type === 'basic' && !response.redirected) {
        try { await cache.put(request, response.clone()); } catch { /* Keep browsing if quota is full. */ }
      }
      return response;
    } catch (error) {
      const saved = await cache.match(request) || (view ? await cache.match(index) : undefined);
      if (saved) return saved;
      throw error;
    }
  })());
});
