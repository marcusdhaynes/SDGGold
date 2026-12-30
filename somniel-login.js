/* Somniel Login host adapter for SDGGold.
   The login panel, identity client, and account manager are loaded at runtime
   from the canonical Somniel modules (always latest, never copied here), so
   SDGGold automatically follows every Somniel Login change. This file only
   wires the panel to SDGGold; if the canonical modules cannot load, SDGGold
   keeps working exactly as before and the panel shows a retry message. */
(function () {
  'use strict';
  var APP = 'SDGGold';
  var APP_NAME = 'your SDGGold workspace';
  var KEY = 'sdggold.somniel';
  var FLOATING = false;
  var OPEN_SELECTORS = ['#account','#studio-login'];
  var BASE = 'https://marcusdhaynes.github.io/Somniel/somniel-login/v1/';
  var PORTAL = 'https://marcusdhaynes.github.io/Somniel/somniel-login/account/';
  var OWNER_APP = 'sdggold-pages', OWNER_CALLBACK = 'https://marcusdhaynes.github.io/SDGGold/', RELAY = 'sdggold_oauth';
  var ownerAdapter = null, ownerControl = null, ownerReturn = null;
  var canonical = location.origin + location.pathname === OWNER_CALLBACK;

  var panel = null, identityMod = null, accountMod = null, identity = null;
  var user = null, providers = {}, busy = false;
  var root = null, dialog = null, button = null;
  var listeners = new Set();
  var readyResolve;
  var ready = new Promise(function (r) { readyResolve = r; });

  /* Capture our OAuth return synchronously, before any app auth library can
     see the code. Only when this app started a Somniel sign-in (pending PKCE
     verifier present); other ?code= returns are left untouched. */
  var pending = null;
  try { pending = JSON.parse(sessionStorage.getItem(KEY + '.pkce.v1') || 'null'); } catch (e) {}
  var callbackCode = null, callbackError = false;
  try {
    var url = new URL(location.href);
    if (canonical && url.searchParams.has('shellagram_result') && url.searchParams.has('shellagram_state')) {
      ownerReturn = url.href;
    } else if (canonical && url.searchParams.has(RELAY)) {
      var nonce = url.searchParams.get(RELAY), relayCode = url.searchParams.get('code');
      var relayValid = pending && pending.nonce === nonce && /^[-A-Za-z0-9_]{32}$/.test(nonce || '') &&
        /^[-A-Za-z0-9_]{43}$/.test(pending.verifier || '') && Date.now() - pending.time >= 0 &&
        Date.now() - pending.time < 600000 && url.searchParams.getAll(RELAY).length === 1;
      if (relayValid) {
        if (!url.searchParams.has('error') && relayCode && relayCode.length <= 2048 && url.searchParams.getAll('code').length === 1) callbackCode = relayCode;
        else callbackError = true;
        for (var k of [RELAY,'code','error','error_description']) url.searchParams.delete(k);
        history.replaceState(null, '', url.pathname + url.search + url.hash);
      }
    } else if (pending && !pending.nonce && url.searchParams.has('code')) {
      callbackCode = url.searchParams.get('code');
      url.searchParams.delete('code');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    } else if (pending && !pending.nonce && url.searchParams.has('error')) {
      callbackError = true;
      url.searchParams.delete('error');
      url.searchParams.delete('error_description');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  } catch (e) {}

  function encode(bytes) {
    return btoa(String.fromCharCode.apply(null, Array.from(bytes)))
      .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  }
  function status(text) {
    var el = root && root.querySelector('#accountInlineStatus');
    if (el) el.textContent = text || '';
  }
  function keepConsent() {
    try { return localStorage.getItem('somniel.keepSignedIn.v1') === '1'; } catch (e) { return false; }
  }
  function emit() {
    var detail = { user: user ? { id: user.id, email: user.email || '' } : null };
    listeners.forEach(function (f) { try { f(detail); } catch (e) {} });
    window.dispatchEvent(new CustomEvent('somniel-login-change', { detail: detail }));
    if (button) button.textContent = user ? 'Somniel Account' : 'Somniel Login';
  }
  function applyKeep() {
    var box = root && root.querySelector('#keepSignedIn');
    var keep = box ? box.checked : keepConsent();
    try {
      if (keep) localStorage.setItem('somniel.keepSignedIn.v1', '1');
      else localStorage.removeItem('somniel.keepSignedIn.v1');
    } catch (e) {}
    if (identity && identityMod) {
      if (keep) identity.useStorage(localStorage, identityMod.SHARED_SESSION_KEY);
      else if (identity.sessionKey === identityMod.SHARED_SESSION_KEY) {
        identity.useStorage(sessionStorage, KEY + '.session.v1');
      }
    }
  }
  async function loadModules() {
    if (panel && identity) return true;
    try {
      var bust = '?load=' + Date.now();
      var mods = await Promise.all([
        import(BASE + 'panel.mjs' + bust),
        import(BASE + 'identity.mjs' + bust),
        import(BASE + 'account-manager.mjs' + bust)
      ]);
      panel = mods[0]; identityMod = mods[1]; accountMod = mods[2];
      if (typeof panel.mountSomnielLogin !== 'function' ||
          typeof identityMod.SomnielIdentity !== 'function') throw Error('Incompatible Somniel Login');
      var keep = keepConsent();
      identity = new identityMod.SomnielIdentity(undefined, undefined,
        keep ? localStorage : sessionStorage,
        { sessionKey: keep ? identityMod.SHARED_SESSION_KEY : KEY + '.session.v1' });
      if (canonical) {
        try {
          var ownerModules = await Promise.all([import(BASE+'direct-owner-consent-client.mjs'+bust),import(BASE+'shellagram-owner-consent-config.mjs'+bust)]);
          var cfg = ownerModules[1].qualifiedShellagramOwnerConsent(OWNER_APP,OWNER_CALLBACK);
          if (cfg) ownerAdapter = ownerModules[0].createDirectOwnerConsentAdapter({identity:identity,storage:sessionStorage,appId:OWNER_APP,...cfg,postLaunch:function({action,launch}){
            var f=document.createElement('form');f.method='POST';f.action=action;f.target='_top';
            var i=document.createElement('input');i.type='hidden';i.name='launch';i.value=launch;f.append(i);document.body.append(f);f.submit();
          }});
        } catch(e) {}
      }
      return true;
    } catch (e) {
      panel = null; identity = null;
      return false;
    }
  }
  function ensureRoot() {
    if (!root) {
      root = document.createElement('section');
      root.id = KEY.replace(/\./g, '-') + '-mount';
      root.setAttribute('aria-live', 'polite');
    }
    return root;
  }
  function renderFallback() {
    ensureRoot();
    root.removeAttribute('data-somniel-login');
    root.innerHTML = '';
    var p = document.createElement('p');
    p.textContent = 'Somniel Login could not load. ' + APP + ' still works without it. ' +
      'Check your connection and try again, or open your Somniel account page.';
    var retry = document.createElement('button');
    retry.type = 'button'; retry.textContent = 'Try Again';
    retry.onclick = function () { init(); };
    var link = document.createElement('a');
    link.href = PORTAL; link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.textContent = 'Open Somniel Account';
    root.append(p, retry, document.createElement('br'), link);
  }
  function wire() {
    root.querySelectorAll('[data-provider-id]').forEach(function (b) {
      b.addEventListener('click', function (event) { return startProvider(b,event); });
    });
    var box = root.querySelector('#keepSignedIn');
    if (box) box.addEventListener('change', applyKeep);
  }
  /* SDGGold: Stay Logged In is forced checked and its row hidden.
     Only the Stay row is hidden -- the Shellagram authorization row
     (#shellagramOneQrRow / #connectShellagram, which shares the
     .sl-keep-signed-in class) must stay visible so the user can
     authorize (or not) connecting Telegram messages to Shellagram.
     Forcing the box here writes nothing: no session is created,
     moved, or cleared by rendering. */
  function hideKeep() {
    var box = root && root.querySelector('#keepSignedIn');
    if (!box) return;
    box.checked = true;
    var row = box.closest ? box.closest('label') : box.parentNode;
    if (row && row.id !== 'shellagramOneQrRow') row.style.display = 'none';
    var authRow = root.querySelector('#shellagramOneQrRow');
    if (authRow) authRow.style.display = '';
  }
  async function render() {
    if (!panel || !identity) { renderFallback(); return; }
    ensureRoot();
    if (!root.hasAttribute('data-somniel-login')) {
      var mounted=panel.mountSomnielLogin(root, { appName: APP_NAME, compact: true, inlineAccount: true, shellagramConsent:ownerAdapter?{officialOwnerApprovalReady:true,startOfficialOwnerApproval:args=>ownerAdapter.afterPkce(args)}:null });
      ownerControl=mounted?.shellagramConsent;
      wire();
    }
    var box = root.querySelector('#keepSignedIn');
    if (box) box.checked = keepConsent();
    hideKeep();
    if (user) {
      var username = '';
      try { username = await accountMod.readUsername(identity, user.id); } catch (e) {}
      try {
        panel.showSomnielAccount(root, {
          identity: identity, user: user, username: username,
          providers: providers, onSignOut: signOut
        });
        return;
      } catch (e) { /* fall through to sign-in view */ }
    }
    panel.showSomnielSignIn(root);
    if (panel.applyProviderAvailability) panel.applyProviderAvailability(root, providers, busy);
  }
  /* ---- Inline one-QR (SDGGold only) ------------------------------------
     Shellagram authorization checked (#connectShellagram) + Telegram
     expands the panel downward in place and shows the single
     Shellagram Telegram QR here: no popup, no new page, no second QR.
     The canonical panel intercepts that same click in capture phase on
     the login root and would open a popup, so this adapter intercepts
     earlier, in capture phase on window, and only for #oauth-telegram
     inside this app's login root with #connectShellagram checked.
     Stay Logged In is forced checked/invisible in SDGGold (hideKeep),
     so authorization-unchecked Telegram is the normal persisted
     Telegram OIDC flow with no Shellagram; every other provider is
     untouched and keeps the canonical flow exactly, including the
     owner-relay / direct-owner-consent path below
     (startProvider(b,event), shellagram_result, relay PKCE);
     authorized Telegram goes inline instead of the owner/popup flow. */
  var EMBED = 'https://shellagram.somniel.com/sso/one-qr/embed/';
  var QR_POLL_MS = 1200;
  var QR_MAX_RESTARTS = 5;
  var oneQrMod = null, qr = null, qrEls = null, qrSeq = 0;

  function loadOneQr() {
    if (oneQrMod) return Promise.resolve(oneQrMod);
    return import(BASE + 'one-qr.mjs').then(function (m) { oneQrMod = m; return m; });
  }
  function newQrState() {
    if (oneQrMod && oneQrMod.newOneQrState) return oneQrMod.newOneQrState();
    return encode(crypto.getRandomValues(new Uint8Array(32)));
  }
  function embedPost(path, body, csrf) {
    var headers = { 'Content-Type': 'application/json' };
    if (csrf) headers['X-QR-Login-CSRF'] = csrf;
    return fetch(EMBED + path, {
      method: 'POST', headers: headers, body: JSON.stringify(body),
      cache: 'no-store', credentials: 'omit', redirect: 'error',
      referrerPolicy: 'no-referrer', keepalive: path === 'cancel'
    }).then(async function (res) {
      var data = null;
      try { data = await res.json(); } catch (e) {}
      return { ok: res.ok, status: res.status, data: data || {} };
    });
  }
  function qrStatus(text) {
    if (qrEls) qrEls.status.textContent = text || '';
  }
  function ensureQrStyle() {
    if (document.getElementById('sdggold-inline-qr-style')) return;
    var style = document.createElement('style');
    style.id = 'sdggold-inline-qr-style';
    style.textContent =
      '.sdg-qr{overflow:hidden;height:0;opacity:0;transition:height .38s ease,opacity .3s ease}' +
      '.sdg-qr[hidden]{display:none!important}' +
      '.sdg-qr-inner{display:flex;flex-direction:column;align-items:center;gap:10px;' +
      'padding:18px 12px 6px;text-align:center}' +
      '.sdg-qr-title{font-size:15px;font-weight:650;letter-spacing:.01em}' +
      '.sdg-qr-sub{font-size:12px;opacity:.72;max-width:300px;line-height:1.45;margin:-4px 0 2px}' +
      '.sdg-qr-img{width:220px;height:220px;max-width:72vw;aspect-ratio:1;background:#fff;' +
      'border-radius:16px;padding:10px;box-sizing:border-box;box-shadow:0 6px 24px rgba(0,0,0,.28)}' +
      '.sdg-qr-img[hidden]{display:none!important}' +
      '.sdg-qr-wait{display:flex;align-items:center;gap:8px;font-size:12.5px;opacity:.85;min-height:18px}' +
      '.sdg-qr-dot{width:7px;height:7px;border-radius:50%;background:currentColor;' +
      'animation:sdg-qr-pulse 1.1s ease-in-out infinite}' +
      '@keyframes sdg-qr-pulse{0%,100%{opacity:.25;transform:scale(.8)}50%{opacity:1;transform:scale(1.15)}}' +
      '.sdg-qr-actions{display:flex;gap:8px;align-items:center}' +
      '.sdg-qr-btn{font:inherit;font-size:12.5px;padding:7px 16px;border-radius:999px;cursor:pointer;' +
      'border:1px solid rgba(140,150,200,.45);background:transparent;color:inherit}' +
      '.sdg-qr-btn:hover{border-color:rgba(170,180,230,.8)}' +
      '.sdg-qr-btn[hidden]{display:none!important}' +
      '.sdg-qr-pw{display:flex;flex-direction:column;gap:10px;align-items:center;width:min(280px,80vw)}' +
      '.sdg-qr-pw[hidden]{display:none!important}' +
      '.sdg-qr-pw input{font:inherit;font-size:14px;width:100%;box-sizing:border-box;padding:10px 14px;' +
      'border-radius:12px;border:1px solid rgba(140,150,200,.45);background:rgba(0,0,0,.18);color:inherit}' +
      '@media (prefers-reduced-motion:reduce){.sdg-qr{transition:none}.sdg-qr-dot{animation:none}}';
    document.head.append(style);
  }
  function ensureQrUi() {
    if (qrEls && qrEls.region.parentNode) return qrEls;
    ensureQrStyle();
    var region = document.createElement('div');
    region.className = 'sdg-qr';
    region.id = 'sdggold-inline-qr';
    region.setAttribute('role', 'region');
    region.setAttribute('aria-label', 'Telegram QR sign-in');
    region.hidden = true;
    var inner = document.createElement('div');
    inner.className = 'sdg-qr-inner';
    var title = document.createElement('div');
    title.className = 'sdg-qr-title';
    title.textContent = 'Scan with Telegram';
    var sub = document.createElement('p');
    sub.className = 'sdg-qr-sub';
    sub.textContent = "Go To Telegram App > Settings > Devices > Add Device, then scan Telegram's secure QR Code.";
    var img = document.createElement('img');
    img.className = 'sdg-qr-img';
    img.alt = 'Telegram sign-in QR code';
    img.width = 220; img.height = 220;
    img.hidden = true;
    var pwForm = document.createElement('form');
    pwForm.className = 'sdg-qr-pw';
    pwForm.hidden = true;
    var pwInput = document.createElement('input');
    pwInput.type = 'password';
    pwInput.autocomplete = 'current-password';
    pwInput.placeholder = 'Two-step verification password';
    pwInput.setAttribute('aria-label', 'Telegram two-step verification password');
    var pwBtn = document.createElement('button');
    pwBtn.type = 'submit';
    pwBtn.className = 'sdg-qr-btn';
    pwBtn.textContent = 'Continue';
    pwForm.append(pwInput, pwBtn);
    pwForm.addEventListener('submit', function (e) {
      e.preventDefault();
      submitQrPassword();
    });
    var wait = document.createElement('div');
    wait.className = 'sdg-qr-wait';
    var dot = document.createElement('span');
    dot.className = 'sdg-qr-dot';
    dot.setAttribute('aria-hidden', 'true');
    var statusEl = document.createElement('span');
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');
    wait.append(dot, statusEl);
    var actions = document.createElement('div');
    actions.className = 'sdg-qr-actions';
    var retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'sdg-qr-btn';
    retry.textContent = 'Retry';
    retry.hidden = true;
    retry.addEventListener('click', function () {
      if (!qr) return;
      qr.restarts = 0; qr.errors = 0;
      retry.hidden = true;
      beginQrFlow(qr);
    });
    var cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'sdg-qr-btn';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', function () { cancelInlineQr(); });
    actions.append(retry, cancel);
    inner.append(title, sub, img, pwForm, wait, actions);
    region.append(inner);
    /* Below the checkbox / social area, inside the panel. */
    var social = root.querySelector('#socialLogin');
    if (social && social.parentNode) {
      social.parentNode.insertBefore(region, social.nextSibling);
    } else {
      root.append(region);
    }
    qrEls = { region: region, inner: inner, img: img, status: statusEl, dot: dot,
      pwForm: pwForm, pwInput: pwInput, pwBtn: pwBtn, retry: retry, cancel: cancel };
    return qrEls;
  }
  function setTelegramExpanded(expanded) {
    var btn = root && root.querySelector('#oauth-telegram');
    if (btn) {
      btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      btn.setAttribute('aria-controls', 'sdggold-inline-qr');
    }
  }
  function expandQr() {
    var els = ensureQrUi();
    els.region.hidden = false;
    els.region.style.height = '0px';
    els.region.style.opacity = '0';
    void els.region.offsetHeight;
    els.region.style.height = els.inner.scrollHeight + 'px';
    els.region.style.opacity = '1';
    setTelegramExpanded(true);
    setTimeout(function () {
      if (qr && !els.region.hidden) els.region.style.height = 'auto';
    }, 420);
  }
  function collapseQr() {
    if (!qrEls) return;
    var region = qrEls.region;
    setTelegramExpanded(false);
    if (region.hidden) return;
    region.style.height = region.scrollHeight + 'px';
    void region.offsetHeight;
    region.style.height = '0px';
    region.style.opacity = '0';
    setTimeout(function () {
      if (!qr) { region.hidden = true; region.style.height = ''; }
    }, 420);
  }
  function qrAlive(flow) { return qr === flow && !flow.cancelled && !flow.done; }
  function scheduleQrPoll(flow, ms) {
    clearTimeout(flow.timer);
    flow.timer = setTimeout(function () { pollQr(flow); }, ms == null ? QR_POLL_MS : ms);
  }
  function showQrRetry(flow, text) {
    clearTimeout(flow.timer);
    qrStatus(text);
    if (qrEls) { qrEls.retry.hidden = false; qrEls.dot.style.display = 'none'; }
  }
  function restartQr(flow, text) {
    if (!qrAlive(flow)) return;
    if (flow.restarts >= QR_MAX_RESTARTS) {
      showQrRetry(flow, 'The QR code expired. Tap Retry for a new one.');
      return;
    }
    flow.restarts += 1;
    flow.errors = 0;
    flow.flowId = null; flow.csrf = null; flow.lastQr = null;
    if (qrEls) { qrEls.pwForm.hidden = true; qrEls.img.hidden = false; }
    qrStatus(text || 'Refreshing QR code…');
    clearTimeout(flow.timer);
    flow.timer = setTimeout(function () { beginQrFlow(flow); }, 500);
  }
  async function beginQrFlow(flow) {
    if (!qrAlive(flow)) return;
    if (qrEls) { qrEls.retry.hidden = true; qrEls.dot.style.display = ''; }
    qrStatus(flow.restarts ? 'Refreshing QR code…' : 'Preparing your QR code…');
    try {
      flow.state = newQrState();
      var res = await embedPost('begin', {
        state: flow.state,
        returnTo: location.origin + location.pathname
      });
      if (!qrAlive(flow)) return;
      if (!res.ok || !res.data.flowId || !res.data.csrf) throw Error('begin failed');
      flow.flowId = res.data.flowId;
      flow.csrf = res.data.csrf;
      flow.expiresAt = res.data.expiresAt || null;
      flow.errors = 0;
      scheduleQrPoll(flow, 0);
    } catch (e) {
      if (!qrAlive(flow)) return;
      flow.errors += 1;
      if (flow.errors > 3) {
        showQrRetry(flow, 'The QR code could not be prepared. Tap Retry to try again.');
      } else {
        qrStatus('Reconnecting…');
        clearTimeout(flow.timer);
        flow.timer = setTimeout(function () { beginQrFlow(flow); }, 1500);
      }
    }
  }
  function qrExpired(flow, data) {
    var exp = data && data.expiresAt != null ? data.expiresAt : flow.expiresAt;
    if (exp == null) return false;
    var t = typeof exp === 'number' ? (exp < 1e12 ? exp * 1000 : exp) : Date.parse(exp);
    return Number.isFinite(t) && Date.now() > t + 2000;
  }
  async function pollQr(flow) {
    if (!qrAlive(flow) || !flow.flowId) return;
    var res;
    try {
      res = await embedPost('status', { flowId: flow.flowId }, flow.csrf);
    } catch (e) {
      if (!qrAlive(flow)) return;
      flow.errors += 1;
      if (flow.errors > 4) restartQr(flow);
      else { qrStatus('Reconnecting…'); scheduleQrPoll(flow, 2000); }
      return;
    }
    if (!qrAlive(flow)) return;
    var data = res.data || {};
    if (!res.ok) {
      if (res.status === 404 || res.status === 410) { restartQr(flow); return; }
      flow.errors += 1;
      if (flow.errors > 4) restartQr(flow);
      else scheduleQrPoll(flow, 2000);
      return;
    }
    flow.errors = 0;
    if (data.csrf) flow.csrf = data.csrf;
    if (data.expiresAt != null) flow.expiresAt = data.expiresAt;
    var state = String(data.state || '').toLowerCase();
    if (data.assertion) { finishQr(flow, data.assertion); return; }
    if (state === 'password' || state === 'password_required' || state === '2fa') {
      if (qrEls && qrEls.pwForm.hidden) {
        qrEls.pwForm.hidden = false;
        qrEls.img.hidden = true;
        qrStatus('Enter your Telegram two-step verification password.');
        try { qrEls.pwInput.focus(); } catch (e) {}
      }
      scheduleQrPoll(flow, 2000);
      return;
    }
    if (state === 'expired' || state === 'failed' || state === 'error' ||
        state === 'cancelled' || state === 'canceled') {
      restartQr(flow);
      return;
    }
    if (qrExpired(flow, data)) { restartQr(flow); return; }
    if (qrEls) {
      qrEls.pwForm.hidden = true;
      if (typeof data.qrDataUrl === 'string' &&
          data.qrDataUrl.indexOf('data:image/') === 0 &&
          data.qrDataUrl !== flow.lastQr) {
        flow.lastQr = data.qrDataUrl;
        qrEls.img.src = data.qrDataUrl;
      }
      if (flow.lastQr) qrEls.img.hidden = false;
    }
    qrStatus(flow.lastQr ? 'Waiting for you to scan…' : 'Preparing your QR code…');
    scheduleQrPoll(flow);
  }
  async function submitQrPassword() {
    var flow = qr;
    if (!flow || !flow.flowId || !qrEls) return;
    var password = qrEls.pwInput.value;
    if (!password) return;
    qrEls.pwBtn.disabled = true;
    qrStatus('Verifying…');
    try {
      var res = await embedPost('password',
        { flowId: flow.flowId, password: password }, flow.csrf);
      qrEls.pwInput.value = '';
      if (!qrAlive(flow)) return;
      if (!res.ok) {
        qrStatus('That password was not accepted. Try again.');
        try { qrEls.pwInput.focus(); } catch (e) {}
        return;
      }
      if (res.data && res.data.assertion) { finishQr(flow, res.data.assertion); return; }
      qrStatus('Verifying…');
      scheduleQrPoll(flow, 0);
    } catch (e) {
      qrEls.pwInput.value = '';
      if (qrAlive(flow)) qrStatus('That password could not be sent. Try again.');
    } finally {
      if (qrEls) qrEls.pwBtn.disabled = false;
    }
  }
  async function finishQr(flow, assertion) {
    if (!qrAlive(flow)) return;
    flow.done = true;
    clearTimeout(flow.timer);
    qrStatus('Finishing sign-in…');
    try {
      var mod = await loadOneQr();
      var session = await mod.exchangeAssertion(assertion, { state: flow.state });
      try { localStorage.setItem('somniel.keepSignedIn.v1', '1'); } catch (e) {}
      if (!identity || !identityMod) await loadModules();
      if (!identity || !identityMod) throw Error('Somniel Login is unavailable.');
      /* Shared session, exactly as the canonical one-QR adoption stores
         it; the one QR authorized Somniel + Shellagram together. */
      identity.useStorage(localStorage, identityMod.SHARED_SESSION_KEY);
      identity.adoptSession(session);
      if (session.username && identityMod.writeUsernameCache) {
        try { identityMod.writeUsernameCache(session.username); } catch (e) {}
      }
      if (qr === flow) qr = null;
      if (qrEls) qrEls.pwInput.value = '';
      collapseQr();
      await refreshUser();
      status(session.username ? 'Signed in as @' + session.username + '.' : 'Signed in.');
    } catch (e) {
      if (qr !== flow) return;
      flow.done = false;
      flow.flowId = null; flow.csrf = null;
      showQrRetry(flow, 'Sign-in could not be verified. Tap Retry for a new QR code.');
    }
  }
  function cancelInlineQr() {
    var flow = qr;
    if (!flow) return;
    flow.cancelled = true;
    clearTimeout(flow.timer);
    qr = null;
    if (qrEls) {
      qrEls.pwInput.value = '';
      qrEls.pwForm.hidden = true;
      qrEls.retry.hidden = true;
    }
    collapseQr();
    if (flow.flowId) {
      embedPost('cancel', { flowId: flow.flowId }, flow.csrf).catch(function () {});
    }
  }
  function startInlineQr() {
    if (qr) {
      if (qrEls) qrEls.region.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    hideKeep(); /* authorized Telegram forces Stay checked, persisted */
    applyKeep();
    qr = { id: ++qrSeq, state: null, flowId: null, csrf: null, expiresAt: null,
      timer: null, restarts: 0, errors: 0, lastQr: null, cancelled: false, done: false };
    var els = ensureQrUi();
    els.img.hidden = true;
    els.img.removeAttribute('src');
    els.pwForm.hidden = true;
    els.pwInput.value = '';
    els.retry.hidden = true;
    els.dot.style.display = '';
    expandQr();
    loadOneQr().catch(function () {});
    beginQrFlow(qr);
  }
  /* Earlier than the canonical panel's root capture listener: window
     capture runs first, so the popup flow never starts for this case. */
  window.addEventListener('click', function (e) {
    if (!root || !e.target || !e.target.closest) return;
    /* Choosing another provider mid-flow abandons the inline QR. */
    if (qr) {
      var other = e.target.closest('[data-provider-id]');
      if (other && root.contains(other) && other.id !== 'oauth-telegram') {
        cancelInlineQr();
        return;
      }
    }
    var btn = e.target.closest('#oauth-telegram');
    if (!btn || !root.contains(btn) || btn.disabled) return;
    var auth = root.querySelector('#connectShellagram');
    if (!auth || !auth.checked || auth.disabled) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    e.stopPropagation();
    startInlineQr();
  }, true);
  window.addEventListener('change', function (e) {
    if (!qr || !root || !e.target ||
        (e.target.id !== 'connectShellagram' && e.target.id !== 'keepSignedIn')) return;
    if (!root.contains(e.target) || e.target.checked) return;
    cancelInlineQr();
  }, true);
  window.addEventListener('keydown', function (e) {
    if (!qr || e.key !== 'Escape') return;
    if (dialog && dialog.open) return; /* dialog close handler cancels */
    cancelInlineQr();
  }, true);

  async function startProvider(b,event) {
    if (busy || !identity) return;
    var info = (panel.PROVIDERS || []).find(function (p) { return p.id === b.dataset.providerId; });
    var provider = info && info.auth;
    if (!provider || providers[provider] !== true) {
      status('That sign-in option is not configured yet.');
      return;
    }
    var requested=ownerControl?.takeIntent(provider,event)===true;
    busy = true;
    if (panel.applyProviderAvailability) panel.applyProviderAvailability(root, providers, true);
    try {
      applyKeep();
      status('Opening secure sign-in…');
      var verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
      var challenge = encode(new Uint8Array(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      if(canonical){
        var nonce=encode(crypto.getRandomValues(new Uint8Array(24)));
        var optedIn=ownerAdapter?.capture({requested,provider,challenge})===true;
        sessionStorage.setItem(KEY+'.pkce.v1',JSON.stringify({verifier,nonce,provider,time:Date.now()}));
        var params=new URLSearchParams({[RELAY]:'1',origin:location.origin,nonce,provider,challenge});
        if(optedIn&&provider==='custom:telegram')params.set('owner_consent','1');
        location.assign(PORTAL+'#'+params.toString());
      }else{
        sessionStorage.setItem(KEY+'.pkce.v1',JSON.stringify({verifier,time:Date.now()}));
        location.assign(identityMod.oauthURL(provider, location.origin + location.pathname, challenge));
      }
    } catch (e) {
      busy = false;
      status((e && e.message) || 'Sign-in could not start.');
      if (panel.applyProviderAvailability) panel.applyProviderAvailability(root, providers, false);
    }
  }
  async function refreshUser() {
    user = (identity && identity.signedIn) ? await identity.getUser() : null;
    emit();
    await render();
  }
  async function signOut() {
    ownerAdapter?.clear();
    var shared = identity && identityMod && identity.sessionKey === identityMod.SHARED_SESSION_KEY;
    try { if (identity) await identity.signOut(); } catch (e) {}
    if (shared) { try { localStorage.removeItem(identityMod.SHARED_SESSION_KEY); } catch (e) {} }
    user = null;
    emit();
    await render();
    status('Signed out.');
  }
  function ensureDialog() {
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.id = KEY.replace(/\./g, '-') + '-dialog';
    dialog.setAttribute('aria-label', 'Somniel Login');
    dialog.style.cssText = 'width:min(680px,calc(100vw - 24px));max-height:calc(100dvh - 24px);' +
      'overflow:auto;border:0;padding:0;background:transparent';
    var close = document.createElement('button');
    close.type = 'button'; close.textContent = '✕ Close';
    close.style.cssText = 'display:block;margin:0 0 8px auto;padding:8px 14px;border-radius:999px;' +
      'border:1px solid #57618c;background:#20294b;color:#f5f4ff;cursor:pointer;font:inherit';
    close.onclick = function () { dialog.close(); };
    dialog.append(close, ensureRoot());
    dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
    /* Closing the dialog (✕, backdrop, or Escape) cancels any inline QR. */
    dialog.addEventListener('close', function () { cancelInlineQr(); });
    document.body.append(dialog);
    return dialog;
  }
  function openDialog() {
    ensureDialog();
    if (root.parentNode !== dialog) dialog.append(root);
    if (!dialog.open) dialog.showModal();
    render();
  }
  function mountInto(el) {
    if (!el) return;
    el.append(ensureRoot());
    render();
  }
  function buildUi() {
    if (!document.body) return;
    if (FLOATING && !button) {
      button = document.createElement('button');
      button.type = 'button';
      button.id = KEY.replace(/\./g, '-') + '-button';
      button.textContent = user ? 'Somniel Account' : 'Somniel Login';
      button.style.cssText = 'position:fixed;left:14px;bottom:14px;z-index:9999;padding:9px 16px;' +
        'border-radius:999px;border:1px solid #57618c;background:#20294bee;color:#f5f4ff;' +
        'cursor:pointer;font:600 13px system-ui,sans-serif;box-shadow:0 4px 18px #0006';
      button.onclick = openDialog;
      document.body.append(button);
    }
    if (OPEN_SELECTORS.length) {
      document.addEventListener('click', function (e) {
        var hit = e.target && e.target.closest && e.target.closest(OPEN_SELECTORS.join(','));
        if (!hit) return;
        e.preventDefault();
        e.stopPropagation();
        openDialog();
      }, true);
    }
  }
  async function init() {
    var ok = await loadModules();
    if (!ok) { renderFallback(); readyResolve(false); return false; }
    ensureRoot();
    await render();
    identity.providers().then(function (p) {
      providers = p;
      if (!user) render();
    }).catch(function () {});
    try {
      if(ownerReturn){
        var restored=await identity.restore().catch(()=>false);
        if(restored&&ownerAdapter)await ownerAdapter.completeOwnerReturn(ownerReturn);
        var cleaned=new URL(location.href);
        for(var k of ['shellagram_result','shellagram_state'])cleaned.searchParams.delete(k);
        history.replaceState(null,'',cleaned.pathname+cleaned.search+cleaned.hash);
        ownerReturn=null;
        if(restored)await refreshUser();
      } else if (callbackCode && pending && pending.verifier) {
        await identity.exchangeCode(callbackCode, pending.verifier);
        sessionStorage.removeItem(KEY + '.pkce.v1');
        callbackCode = null;
        var ownerResult=await ownerAdapter?.afterPkce({provider:pending.provider,verifier:pending.verifier,verifiedSignIn:true});
        if(ownerResult?.kind==='approval-pending'){readyResolve(true);return true;}
        await refreshUser();
        if (FLOATING || OPEN_SELECTORS.length) openDialog();
      } else if (callbackError) {
        ownerAdapter?.clear();
        sessionStorage.removeItem(KEY + '.pkce.v1');
        callbackError = false;
        await render();
        status('Sign-in could not be completed. Please try again.');
        if (FLOATING || OPEN_SELECTORS.length) openDialog();
      } else if (await identity.restore().catch(function () { return false; })) {
        await refreshUser();
      }
    } catch (e) {
      ownerAdapter?.clear();
      user = null;
      emit();
      await render();
      status('Your sign-in could not be completed. Please try again.');
    }
    readyResolve(true);
    return true;
  }

  window.SDGGoldSomniel = {
    ready: ready,
    open: openDialog,
    mountInto: mountInto,
    user: function () { return user ? { id: user.id, email: user.email || '' } : null; },
    token: async function () {
      await ready;
      if (!identity) throw Error('Somniel Login is unavailable right now.');
      return identity.authenticatedToken();
    },
    signOut: signOut,
    onChange: function (f) {
      listeners.add(f);
      return function () { listeners.delete(f); };
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', buildUi);
  } else {
    buildUi();
  }
  init();
})();
