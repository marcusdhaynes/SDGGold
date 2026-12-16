const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');

test('updates stay within the app shell and activate immediately so live web never serves a stale shell', async () => {
  const scope = 'https://example.test/SDGGold/';
  const known = scope + 'index.html';
  const handlers = {};
  let activeName, assets, saved, online = true, skipped = false, claimed = false;
  const deleted = [];
  const cache = {
    async addAll(files) { assets = [...files]; },
    async put(req, value) { saved = value; },
    async match(req) { return (req.url || req) === known ? 'offline index' : undefined; },
  };
  vm.runInNewContext(fs.readFileSync('sw.js','utf8'), {
    URL, Set, self: {
      registration: { scope },
      addEventListener(event, callback) { handlers[event] = callback; },
      skipWaiting() { skipped = true; },
      clients: { async claim() { claimed = true; } }
    },
    caches: {
      async open(name) { activeName = name; return cache; },
      async keys() { return [activeName, activeName.replace('SOMNIEL_SHELL_BUILD','previous'), 'other-app']; },
      async delete(name) { deleted.push(name); }
    },
    async fetch(req, options) {
      assert.equal(options.cache, 'no-cache');
      if (!online) throw new Error('offline');
      return { ok: true, type: 'basic', redirected: false, clone: () => 'public bytes' };
    }
  });
  await new Promise(resolve => handlers.install({ waitUntil: resolve }));
  assert.equal(skipped, true, 'new shell must activate immediately, no stale live web');
  assert.ok(assets.includes(known));
  assert.ok(assets.every(url => url.startsWith(scope)));
  await new Promise(resolve => handlers.activate({ waitUntil: resolve }));
  assert.deepEqual(deleted, [activeName.replace('SOMNIEL_SHELL_BUILD','previous')]);
  assert.equal(claimed, true, 'new shell must claim clients so the next load is current');

  function get(url, method = 'GET', mode = 'same-origin') {
    let response;
    handlers.fetch({ request: { url, method, mode }, respondWith(value) { response = value; } });
    return response;
  }
  assert.equal(get(scope+'api/secrets'), undefined);
  assert.equal(get(scope+'personal.json'), undefined);
  assert.equal(get('https://example.test/Other/index.html'), undefined);
  assert.equal(get(known, 'POST'), undefined);
  assert.equal((await get(known)).ok, true);
  assert.equal(saved, 'public bytes');
  online = false;
  assert.equal(await get(scope+'?theme=dark','GET','navigate'), 'offline index');
});
