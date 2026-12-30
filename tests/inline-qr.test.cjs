/* Inline one-QR proof for the SDGGold Somniel Login adapter.
   Loads somniel-login.js against a minimal fake DOM, mocked canonical
   modules (panel/identity/account/one-qr) and mocked embed fetch, and
   verifies: window-capture intercept beats the panel popup,
   authorization-unchecked / other providers are untouched, QR renders +
   updates in place, expiry restarts in place, 2FA password posts inline,
   authorization-uncheck/Escape/dialog close cancel, Stay Logged In is
   forced checked with only its row hidden (authorization row visible),
   and completion adopts the shared session with the logged-in account
   shown and no reload. Rebased onto live main: the owner-relay /
   direct-owner-consent path (OWNER_APP, shellagram_result, relay PKCE,
   startProvider(b,event)) must survive for authorization-unchecked
   Telegram and other providers; authorized Telegram goes inline. */
const test = require("node:test"), assert = require("node:assert/strict"),
  fs = require("node:fs"), nodeCrypto = require("node:crypto");

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, label, ms = 4000) {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw Error("timeout waiting for " + label);
    await sleep(5);
  }
}

function matches(el, sel) {
  return sel.split(",").some(s => {
    s = s.trim();
    if (!s) return false;
    if (s[0] === "#") return el.id === s.slice(1);
    if (s[0] === ".") return (el.className || "").split(/\s+/).includes(s.slice(1));
    const m = s.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
    if (m) {
      const v = el.getAttribute(m[1]) != null ? el.getAttribute(m[1])
        : m[1].startsWith("data-")
          ? el.dataset[m[1].slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())]
          : null;
      return m[2] === undefined ? v != null : String(v) === m[2];
    }
    return el.tagName === s.toUpperCase();
  });
}

class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = []; this.parentNode = null; this.listeners = [];
    this.attributes = {}; this.dataset = {}; this.style = {};
    this.id = ""; this.className = ""; this._text = "";
    this.hidden = false; this.disabled = false; this.checked = false;
    this.value = ""; this.type = ""; this.open = false;
    this.scrollHeight = 320; this.offsetHeight = 320;
  }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(""); }
  set textContent(v) { this._text = String(v == null ? "" : v); this.children = []; }
  set innerHTML(v) { if (v === "") { this.children = []; this._text = ""; } }
  get nextSibling() {
    if (!this.parentNode) return null;
    const i = this.parentNode.children.indexOf(this);
    return this.parentNode.children[i + 1] || null;
  }
  append(...nodes) { nodes.forEach(n => this.appendChild(n)); }
  appendChild(n) { n.parentNode = this; this.children.push(n); return n; }
  insertBefore(n, ref) {
    n.parentNode = this;
    const i = ref ? this.children.indexOf(ref) : -1;
    if (i < 0) this.children.push(n); else this.children.splice(i, 0, n);
    return n;
  }
  remove() {
    if (this.parentNode) {
      const i = this.parentNode.children.indexOf(this);
      if (i >= 0) this.parentNode.children.splice(i, 1);
      this.parentNode = null;
    }
  }
  setAttribute(k, v) { this.attributes[k] = String(v); if (k === "id") this.id = String(v); }
  getAttribute(k) { return k in this.attributes ? this.attributes[k] : null; }
  hasAttribute(k) { return k in this.attributes; }
  removeAttribute(k) { delete this.attributes[k]; if (k === "src") this.src = ""; }
  contains(n) { for (let p = n; p; p = p.parentNode) if (p === this) return true; return false; }
  closest(sel) { for (let p = this; p; p = p.parentNode) if (p instanceof El && matches(p, sel)) return p; return null; }
  querySelectorAll(sel) {
    const out = [];
    const walk = n => n.children.forEach(c => { if (matches(c, sel)) out.push(c); walk(c); });
    walk(this); return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  addEventListener(type, fn, capture) { this.listeners.push({ type, fn, capture: !!capture }); }
  focus() { this.focused = true; }
  scrollIntoView() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.listeners.filter(l => l.type === "close").forEach(l => l.fn({ target: this })); }
}

function storage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _map: m };
}

function harness(fetchHandler, opts = {}) {
  const calls = { popup: 0, assign: [], fetch: [], exchange: [], adopt: [],
    useStorage: [], account: null, usernameCache: null, imports: [],
    mountOpts: null, takeIntent: [], ownerCapture: [], ownerAfterPkce: [],
    ownerClear: 0, qualified: [] };
  const document = new El("#document");
  document.readyState = "complete";
  document.head = new El("head"); document.body = new El("body");
  document.append(document.head, document.body);
  document.createElement = tag => new El(tag);
  document.getElementById = id => document.querySelector("#" + id);
  const win = new El("#window");
  win.dispatchEvent = () => true;
  const location = Object.assign({ href: "https://sdggold.somniel.com/", origin: "https://sdggold.somniel.com",
    pathname: "/", search: "", assign: u => calls.assign.push(u), reload: () => calls.assign.push("RELOAD") },
    opts.location || {});
  const localStorage = storage(), sessionStorage = storage();

  const panel = {
    PROVIDERS: [{ id: "telegram", auth: "custom:telegram", label: "Telegram" },
      { id: "google", auth: "google", label: "Google" }],
    mountSomnielLogin(root, mountOpts) {
      calls.mountOpts = mountOpts;
      root.setAttribute("data-somniel-login", "v1");
      const pill = new El("div"); pill.id = "slLoggedIn"; pill.hidden = true;
      const label = new El("label"); label.className = "sl-keep-signed-in";
      const box = new El("input"); box.id = "keepSignedIn"; box.type = "checkbox";
      label.append(box);
      const authLabel = new El("label");
      authLabel.className = "sl-keep-signed-in sl-shellagram-consent";
      authLabel.id = "shellagramOneQrRow";
      const auth = new El("input"); auth.id = "connectShellagram"; auth.type = "checkbox";
      authLabel.append(auth);
      const social = new El("div"); social.id = "socialLogin";
      const tg = new El("button"); tg.id = "oauth-telegram";
      tg.dataset.providerId = "telegram"; tg.disabled = true;
      const gg = new El("button"); gg.id = "oauth-google";
      gg.dataset.providerId = "google"; gg.disabled = true;
      social.append(tg, gg);
      const st = new El("p"); st.id = "accountInlineStatus";
      root.append(pill, label, authLabel, social, st);
      /* Canonical panel behaviour: root capture intercept -> popup. */
      root.addEventListener("click", e => {
        const b = e.target.closest && e.target.closest("#oauth-telegram");
        if (!b || b.disabled) return;
        if (!root.querySelector("#connectShellagram").checked) return;
        e.preventDefault(); e.stopImmediatePropagation();
        calls.popup += 1;
      }, true);
      return { shellagramConsent: { takeIntent(provider, event) {
        calls.takeIntent.push(provider);
        /* Panel takeIntent stays false: authorized Telegram is
           intercepted by the panel/adapter, never a host owner flow. */
        return false;
      } } };
    },
    showSomnielSignIn() {},
    showSomnielAccount(root, opts) {
      calls.account = opts;
      const pill = root.querySelector("#slLoggedIn");
      pill.hidden = false; pill.textContent = "Logged in as @" + opts.username;
    },
    applyProviderAvailability(root, providers, busy) {
      root.querySelectorAll("[data-provider-id]").forEach(b => {
        const auth = b.dataset.providerId === "telegram" ? "custom:telegram" : "google";
        b.disabled = !!busy || providers[auth] !== true;
      });
    }
  };
  class SomnielIdentity {
    constructor(_a, _b, store, opts) {
      this.storage = store; this.sessionKey = opts && opts.sessionKey; this.signedIn = false;
    }
    async providers() { return { "custom:telegram": true, google: true }; }
    async restore() { return false; }
    async getUser() { return { id: "u1", email: "m@example.com" }; }
    useStorage(store, key) { this.storage = store; this.sessionKey = key; calls.useStorage.push(key); }
    adoptSession(s) {
      calls.adopt.push(s); this.signedIn = true;
      this.storage.setItem(this.sessionKey, s.refresh_token);
    }
    async signOut() { this.signedIn = false; }
  }
  const mods = {
    "panel.mjs": panel,
    "identity.mjs": { SomnielIdentity, SHARED_SESSION_KEY: "somniel.identity.shared.v1",
      writeUsernameCache: u => { calls.usernameCache = u; },
      oauthURL: p => "https://example.invalid/oauth/" + p },
    "account-manager.mjs": { readUsername: async () => "marcus" },
    "direct-owner-consent-client.mjs": {
      createDirectOwnerConsentAdapter(cfg) {
        calls.ownerAdapterCfg = cfg;
        return {
          capture(args) { calls.ownerCapture.push(args);
            return args.requested === true && args.provider === "custom:telegram"; },
          afterPkce: async args => { calls.ownerAfterPkce.push(args); return null; },
          completeOwnerReturn: async () => {},
          clear() { calls.ownerClear += 1; }
        };
      }
    },
    "shellagram-owner-consent-config.mjs": {
      qualifiedShellagramOwnerConsent(app, cb) {
        calls.qualified.push([app, cb]);
        return { qualified: true };
      }
    },
    "one-qr.mjs": {
      newOneQrState: () => "A".repeat(43),
      exchangeAssertion: async (assertion, opts) => {
        calls.exchange.push({ assertion, state: opts.state });
        return { access_token: "at", refresh_token: "rt", expires_in: 3600,
          username: "marcus", connected: true };
      }
    }
  };
  const __import = async url => {
    calls.imports.push(url);
    const name = Object.keys(mods).find(k => url.includes(k));
    if (!name) throw Error("unknown import " + url);
    return mods[name];
  };
  const fetchMock = async (url, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : {};
    const path = String(url).split("/embed/")[1];
    calls.fetch.push({ url: String(url), path, body, headers: opts.headers || {} });
    const r = await fetchHandler(path, body, calls);
    return { ok: r.status >= 200 && r.status < 300, status: r.status,
      json: async () => r.data || {} };
  };

  let src = fs.readFileSync("somniel-login.js", "utf8");
  src = src.replaceAll("import(", "__import(")
    .replace("var QR_POLL_MS = 1200;", "var QR_POLL_MS = 5;");
  const run = new Function("window", "document", "location", "sessionStorage",
    "localStorage", "history", "crypto", "fetch", "CustomEvent", "__import", src);
  run(win, document, location, sessionStorage, localStorage,
    { replaceState() {} }, nodeCrypto.webcrypto, fetchMock,
    class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } },
    __import);

  function dispatch(target, type, props = {}) {
    const ev = Object.assign({ type, target,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this._stop = true; },
      stopImmediatePropagation() { this._stop = true; this._imm = true; } }, props);
    const ancestors = [];
    for (let p = target.parentNode; p; p = p.parentNode) ancestors.unshift(p);
    const path = [win, document, ...ancestors.filter(n => n !== document)];
    const fire = (node, phase) => {
      for (const l of node.listeners || []) {
        if (l.type !== type) continue;
        if (phase === "capture" && !l.capture) continue;
        if (phase === "bubble" && l.capture) continue;
        l.fn(ev);
        if (ev._imm) return false;
      }
      return !ev._stop;
    };
    for (const n of path) if (!fire(n, "capture")) return ev;
    if (!fire(target, "target")) return ev;
    for (const n of [...path].reverse()) if (!fire(n, "bubble")) return ev;
    return ev;
  }
  return { calls, document, win, localStorage, sessionStorage, dispatch,
    api: () => win.SDGGoldSomniel,
    root: () => document.querySelector("[data-somniel-login]") };
}

async function opened(fetchHandler, opts) {
  const h = harness(fetchHandler, opts);
  await sleep(30);
  h.api().open();
  await sleep(30);
  const root = h.root();
  assert.ok(root, "login root mounted");
  return { h, root, box: root.querySelector("#keepSignedIn"),
    auth: root.querySelector("#connectShellagram"),
    tg: root.querySelector("#oauth-telegram"), gg: root.querySelector("#oauth-google") };
}
const beginOk = () => ({ status: 202, data: { flowId: "f1", csrf: "c1",
  expiresAt: Date.now() + 120000 } });

test("authorized Telegram: inline QR, no popup, updates, completes to account pill", async () => {
  const statuses = [
    { state: "pending", qrDataUrl: "data:image/png;base64,AAA" },
    { state: "pending", qrDataUrl: "data:image/png;base64,BBB" },
    { state: "complete", assertion: "aaa.bbb.ccc" }];
  const { h, root, box, auth, tg } = await opened(async path => {
    if (path === "begin") return beginOk();
    if (path === "status") return { status: 200, data: statuses.shift() || { state: "pending" } };
    return { status: 200, data: {} };
  });
  assert.equal(auth.checked, false, "authorization default unchecked");
  assert.equal(box.checked, true, "Stay forced checked in SDGGold");
  assert.equal(box.parentNode.style.display, "none", "only Stay row hidden");
  assert.notEqual(root.querySelector("#shellagramOneQrRow").style.display, "none",
    "authorization row stays visible");
  auth.checked = true;
  h.dispatch(tg, "click");
  await waitFor(() => h.calls.account, "account shown");
  assert.equal(h.calls.popup, 0, "canonical popup never opened");
  assert.deepEqual(h.calls.assign, [], "no redirect/reload");
  const begin = h.calls.fetch.find(f => f.path === "begin");
  assert.equal(begin.url, "https://shellagram.somniel.com/sso/one-qr/embed/begin");
  assert.match(begin.body.state, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(begin.body.returnTo, "https://sdggold.somniel.com/");
  const statusCalls = h.calls.fetch.filter(f => f.path === "status");
  assert.ok(statusCalls.every(f => f.headers["X-QR-Login-CSRF"] === "c1"
    && f.body.flowId === "f1"));
  const region = root.querySelector("#sdggold-inline-qr");
  assert.ok(region, "expansion region inside panel");
  assert.equal(region.parentNode, root);
  assert.ok(root.children.indexOf(region) > root.children.indexOf(root.querySelector("#socialLogin")),
    "expansion below social area");
  assert.equal(region.querySelector(".sdg-qr-img").src, "data:image/png;base64,BBB",
    "QR image updated in place");
  assert.equal(region.style.height, "0px", "collapsed on success");
  assert.equal(h.calls.exchange.length, 1);
  assert.equal(h.calls.exchange[0].assertion, "aaa.bbb.ccc");
  assert.equal(h.calls.adopt.length, 1);
  assert.ok(h.calls.useStorage.includes("somniel.identity.shared.v1"));
  assert.equal(h.localStorage.getItem("somniel.identity.shared.v1"), "rt");
  assert.equal(h.localStorage.getItem("somniel.keepSignedIn.v1"), "1");
  assert.equal(h.calls.usernameCache, "marcus");
  const pill = root.querySelector("#slLoggedIn");
  assert.equal(pill.hidden, false);
  assert.match(pill.textContent, /@marcus/);
  assert.equal(tg.getAttribute("aria-expanded"), "false");
});

test("authorization-unchecked Telegram (Stay forced) and Google keep canonical flow, no embed calls", async () => {
  const { h, box, auth, tg, gg } = await opened(async () => beginOk());
  assert.equal(auth.checked, false);
  assert.equal(box.checked, true, "Stay forced checked");
  h.dispatch(tg, "click");
  await sleep(60);
  assert.equal(h.calls.popup, 0);
  assert.equal(h.calls.fetch.length, 0, "no embed fetch when authorization unchecked");
  assert.ok(h.calls.assign.some(u => u.includes("custom:telegram")), "normal Telegram OIDC as before");
  assert.equal(h.localStorage.getItem("somniel.keepSignedIn.v1"), "1",
    "Stay-only Telegram persists, no Shellagram");

  const second = await opened(async () => beginOk());
  second.auth.checked = true;
  second.h.dispatch(second.gg, "click");
  await sleep(60);
  assert.equal(second.h.calls.fetch.length, 0, "no embed fetch for Google");
  assert.ok(second.h.calls.assign.some(u => u.includes("google")));
});

test("expiry restarts the QR in place while expanded", async () => {
  let begins = 0;
  const statuses = [{ state: "expired" },
    { state: "pending", qrDataUrl: "data:image/png;base64,NEW" }];
  const { h, root, box, auth, tg } = await opened(async path => {
    if (path === "begin") { begins += 1; return beginOk(); }
    if (path === "status") return { status: 200, data: statuses.shift() || { state: "pending", qrDataUrl: "data:image/png;base64,NEW" } };
    return { status: 200, data: {} };
  });
  auth.checked = true;
  h.dispatch(tg, "click");
  await waitFor(() => begins === 2, "second begin after expiry");
  const region = root.querySelector("#sdggold-inline-qr");
  await waitFor(() => region.querySelector(".sdg-qr-img").src === "data:image/png;base64,NEW",
    "new QR shown");
  assert.equal(region.hidden, false, "still expanded");
  assert.equal(h.calls.popup, 0);
  h.dispatch(auth, "change", {}); /* cleanup: auth still checked, no-op */
  auth.checked = false;
  h.dispatch(auth, "change", {});
  await waitFor(() => h.calls.fetch.some(f => f.path === "cancel"), "cancel on authorization uncheck");
  assert.equal(box.checked, true, "Stay stays forced checked after cancel");
});

test("2FA password posts inline, clears input, then completes", async () => {
  let passwordPosted = false;
  const { h, root, box, auth, tg } = await opened(async (path, body) => {
    if (path === "begin") return beginOk();
    if (path === "password") {
      assert.equal(body.password, "hunter2");
      passwordPosted = true;
      return { status: 200, data: { state: "pending" } };
    }
    if (path === "status") return { status: 200, data: passwordPosted
      ? { state: "complete", assertion: "aaa.bbb.ccc" } : { state: "password" } };
    return { status: 200, data: {} };
  });
  auth.checked = true;
  h.dispatch(tg, "click");
  const region = await waitFor(() => root.querySelector("#sdggold-inline-qr"), "region")
    .then(() => root.querySelector("#sdggold-inline-qr"));
  await waitFor(() => !region.querySelector(".sdg-qr-pw").hidden, "password form shown");
  const input = region.querySelector("input");
  input.value = "hunter2";
  h.dispatch(region.querySelector(".sdg-qr-pw"), "submit");
  await waitFor(() => h.calls.account, "account after 2FA");
  assert.equal(input.value, "", "password cleared");
  const pw = h.calls.fetch.find(f => f.path === "password");
  assert.equal(pw.headers["X-QR-Login-CSRF"], "c1");
  assert.equal(h.calls.popup, 0);
});

test("dialog close cancels the flow", async () => {
  const { h, root, box, auth, tg } = await opened(async path => {
    if (path === "begin") return beginOk();
    if (path === "status") return { status: 200, data: { state: "pending", qrDataUrl: "data:image/png;base64,AAA" } };
    return { status: 200, data: {} };
  });
  auth.checked = true;
  h.dispatch(tg, "click");
  await waitFor(() => h.calls.fetch.some(f => f.path === "status"), "polling");
  const dialog = h.document.querySelector("dialog");
  assert.ok(dialog && dialog.open);
  dialog.close();
  await waitFor(() => h.calls.fetch.some(f => f.path === "cancel"), "cancel posted");
  assert.equal(root.querySelector("#sdggold-inline-qr").style.height, "0px");
});

test("Escape cancels when mounted inline (no dialog)", async () => {
  const h = harness(async path => {
    if (path === "begin") return beginOk();
    if (path === "status") return { status: 200, data: { state: "pending", qrDataUrl: "data:image/png;base64,AAA" } };
    return { status: 200, data: {} };
  });
  await sleep(30);
  const host = new El("div");
  h.document.body.append(host);
  h.api().mountInto(host);
  await sleep(30);
  const root = h.root();
  const auth = root.querySelector("#connectShellagram");
  auth.checked = true;
  h.dispatch(root.querySelector("#oauth-telegram"), "click");
  await waitFor(() => h.calls.fetch.some(f => f.path === "status"), "polling");
  h.dispatch(h.document.body, "keydown", { key: "Escape" });
  await waitFor(() => h.calls.fetch.some(f => f.path === "cancel"), "cancel posted");
});

test("index.html cache-busts the adapter", () => {
  const html = fs.readFileSync("index.html", "utf8");
  assert.match(html, /somniel-login\.js\?v=[^"]+/);
});

const CANONICAL = { location: {
  href: "https://marcusdhaynes.github.io/SDGGold/",
  origin: "https://marcusdhaynes.github.io", pathname: "/SDGGold/" } };

test("live owner-relay survives: Google relay, authorized Telegram inline", async () => {
  const src = fs.readFileSync("somniel-login.js", "utf8");
  for (const marker of ["OWNER_APP", "direct-owner-consent", "shellagram_result",
      "startProvider(b,event)", "sdggold_oauth", "one-qr/embed/"])
    assert.ok(src.includes(marker), "live marker present: " + marker);

  /* Google on the canonical origin: owner relay, no embed. */
  const b = await opened(async () => beginOk(), CANONICAL);
  b.auth.checked = true;
  b.h.dispatch(b.gg, "click");
  await sleep(60);
  assert.equal(b.h.calls.fetch.length, 0, "no embed fetch for Google");
  assert.deepEqual(b.h.calls.takeIntent, ["google"]);
  assert.match(b.h.calls.assign[0], /provider=google/);
  assert.doesNotMatch(b.h.calls.assign[0], /owner_consent/);

  /* Authorized Telegram on the canonical origin: inline QR instead of
     owner/popup -- no relay assign, no owner capture, no popup. */
  const c = await opened(async path => {
    if (path === "begin") return beginOk();
    if (path === "status") return { status: 200,
      data: { state: "pending", qrDataUrl: "data:image/png;base64,AAA" } };
    return { status: 200, data: {} };
  }, CANONICAL);
  c.auth.checked = true;
  c.h.dispatch(c.tg, "click");
  await waitFor(() => c.h.calls.fetch.some(f => f.path === "status"), "inline polling");
  assert.equal(c.h.calls.popup, 0, "no popup");
  assert.deepEqual(c.h.calls.assign, [], "no owner-relay redirect");
  assert.deepEqual(c.h.calls.takeIntent, [], "owner intent not taken");
  assert.equal(c.h.calls.ownerCapture.length, 0);
  assert.ok(c.root.querySelector("#sdggold-inline-qr"), "inline region shown");
  const begin = c.h.calls.fetch.find(f => f.path === "begin");
  assert.equal(begin.body.returnTo, "https://marcusdhaynes.github.io/SDGGold/");
  c.auth.checked = false;
  c.h.dispatch(c.auth, "change", {});
  await waitFor(() => c.h.calls.fetch.some(f => f.path === "cancel"), "cancel on authorization uncheck");
});
