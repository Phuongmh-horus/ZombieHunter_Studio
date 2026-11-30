// End-to-end check of the AppLovin DOM rule on a REAL export (src/export/exporter.js + build/runtime.mjs + data/levels/1.json) in headless Chromium:
//   AppLovin, "MRAID creative" page: "Do not execute any JavaScript code that modifies or references the DOM until the MRAID ready event fires."
// The adapter (src/playable/ads.js, `domAfterReady`) and the entry (src/playable/entry.js main(): `await adapter.sdkReady` when `info.policy.domAfterSdkReady`) implement it;
// test_adapters.mjs covers the adapter alone, this file covers the two together. A spy installed before the page's scripts records every DOM access (document.* lookups, element
// creation, appendChild, document listeners, document.hidden / visibilityState / body / head ...) that comes from the ad page's own scripts (stack frame = the page URL) together
// with the MRAID state at that moment.
//
//   node pipeline/networks/test_entry.mjs [--only unity] [--verbose]        (about 1 minute; the machine is shared: run with nohup + poll)
//
// Scenarios: applovin + a host that answers `ready` after 1.2 s (no DOM access before it, boot afterwards, analytics, CTA); applovin without any host (the wait is bounded by
// sdkWaitMs); applovin with a host that never answers (bounded by sdkReadyTimeoutMs, the ad still boots); unity as the control (not deferred).
import { loadContext, exportPlayable, STORE, launch, waitStatus, sleep } from '../export/harness.mjs';
import { hostFor, AD_URL, MRAID_URL } from './mocks.mjs';

const VERBOSE = process.argv.includes('--verbose');
const ONLY = (() => { const i = process.argv.indexOf('--only'); return i >= 0 ? process.argv[i + 1] : ''; })();

/* ------------------------------------------------------------------------------------------------------------------------------ tiny test kit */

class Checks {
  constructor(name) { this.name = name; this.fail = []; this.n = 0; }
  ok(c, m) { this.n++; if (!c) this.fail.push(m); return !!c; }
  eq(a, b, m) { return this.ok(JSON.stringify(a) === JSON.stringify(b), `${m}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
}
const results = [];
async function scenario(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  const c = new Checks(name);
  const t0 = Date.now();
  try { await fn(c); } catch (e) { c.fail.push('EXCEPTION ' + (e && e.stack || e)); }
  results.push(c);
  console.log(`${c.fail.length ? 'FAIL' : 'ok  '} ${name} (${c.n} checks, ${Date.now() - t0} ms)`);
  for (const f of c.fail) console.log('     - ' + f);
}

/* ------------------------------------------------------------------------------------------------------------------------------ the DOM spy */

/** runs before the page's scripts; only calls whose stack contains the ad page's URL are recorded (the host mock and Playwright itself are not) */
const SPY = `(function () {
  var URL_ = ${JSON.stringify(AD_URL)};
  var log = window.__dom = [];
  window.__domT0 = Date.now();
  function rec(api) {
    try {
      var s = new Error().stack || '';
      if (s.indexOf(URL_) < 0) return;
      var st = 'none';
      try { if (window.mraid && typeof window.mraid.getState === 'function') st = window.mraid.getState(); } catch (e) { st = 'error'; }
      log.push({ api: api, t: Date.now(), mraid: st });
    } catch (e) { /* the spy must never break the page */ }
  }
  function wrap(proto, name, label) {
    var o = proto[name];
    if (typeof o !== 'function') return;
    proto[name] = function () { rec(label || name); return o.apply(this, arguments); };
  }
  function wrapGet(proto, name) {
    var d = Object.getOwnPropertyDescriptor(proto, name);
    if (!d || !d.get) return;
    Object.defineProperty(proto, name, { configurable: true, enumerable: d.enumerable, get: function () { rec('get ' + name); return d.get.call(this); } });
  }
  ['getElementById', 'createElement', 'createElementNS', 'createTextNode', 'querySelector', 'querySelectorAll', 'getElementsByTagName', 'getElementsByClassName'].forEach(function (n) { wrap(Document.prototype, n, 'document.' + n); });
  ['appendChild', 'insertBefore', 'removeChild', 'replaceChild'].forEach(function (n) { wrap(Node.prototype, n, 'Node.' + n); });
  ['append', 'prepend', 'remove', 'setAttribute', 'querySelector', 'querySelectorAll', 'getBoundingClientRect', 'attachShadow'].forEach(function (n) { wrap(Element.prototype, n, 'Element.' + n); });
  ['hidden', 'visibilityState', 'body', 'head', 'documentElement', 'URL', 'readyState', 'activeElement'].forEach(function (n) { wrapGet(Document.prototype, n); });
  var add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type) {
    if (this === document || (typeof Node !== 'undefined' && this instanceof Node)) rec('addEventListener(' + type + ') on ' + (this === document ? 'document' : this.nodeName));
    return add.apply(this, arguments);
  };
})();`;

/* ------------------------------------------------------------------------------------------------------------------------------ session */

let CX = null, BROWSER = null;
const EXPORTS = {};

/** the real export of `network` (cached per network + ad options) */
async function exportOf(network, adExtra = {}) {
  const key = network + JSON.stringify(adExtra);
  if (EXPORTS[key]) return EXPORTS[key];
  const ad = { storeUrls: STORE, orientation: 'auto', title: 'Entry test', ...adExtra };
  const r = await exportPlayable({ level: CX.levels[0].json, settings: {}, ad, network, bank: CX.bank, runtimeJs: CX.rt.code, options: {} });
  if (!r.report.ok) throw new Error(`export of ${network} failed: ` + JSON.stringify(r.report.errors));
  EXPORTS[key] = r;
  return r;
}

async function open(network, hostKind, hostOpts, adExtra) {
  const r = await exportOf(network, adExtra);
  const hm = hostFor(hostKind, hostOpts);
  const ctx = await BROWSER.newContext({ viewport: { width: 480, height: 800 } });
  const log = { requests: [], console: [], errors: [] };
  await ctx.addInitScript({ content: hm.init });
  await ctx.addInitScript({ content: SPY });
  await ctx.route('**/*', async (route) => {
    const url = route.request().url();
    if (!/^https?:/i.test(url)) { await route.continue(); return; }
    log.requests.push(url);
    if (url === AD_URL) { await route.fulfill({ status: 200, contentType: 'text/html', body: Buffer.from(r.html) }); return; }
    const sc = hm.scripts.find((x) => x.url === url);
    if (sc) { await route.fulfill({ status: 200, contentType: 'application/javascript', body: sc.body }); return; }
    if (url === MRAID_URL) { await route.fulfill({ status: 200, contentType: 'application/javascript', body: '/* served by the MRAID host */' }); return; }
    await route.abort('blockedbyclient');
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') log.console.push(`[${t}] ${m.text()}`); });
  page.on('pageerror', (e) => log.errors.push(e.message));
  const t0 = Date.now();
  await page.goto(AD_URL);
  return {
    page, log, t0, r,
    dom: () => page.evaluate(() => window.__dom || []),
    calls: () => page.evaluate(() => window.__calls || []),
    async close() { try { await ctx.close(); } catch (e) { /* ignore */ } },
  };
}

const noErrors = (c, S, what = '') => {
  c.eq(S.log.errors, [], 'page errors' + what);
  c.eq(S.log.console.filter((m) => !/ERR_BLOCKED_BY_CLIENT/.test(m)), [], 'console errors / warnings' + what);
};
const show = (dom) => JSON.stringify(dom.slice(0, 4));

/* ------------------------------------------------------------------------------------------------------------------------------ scenarios */

CX = await loadContext();                                   // builds the runtime once (build/runtime.mjs) and loads data/
BROWSER = await launch();

await scenario('applovin: no DOM access of the ad page before the MRAID ready event; the ad boots right after it; analytics order; CTA = mraid.open', async (c) => {
  const S = await open('applovin', 'applovin', { loadMs: 1200 });
  try {
    await sleep(500);
    const early = await S.dom();
    c.eq(early.length, 0, 'no DOM access 0.5 s after load (host still loading): ' + show(early));
    const w = await waitStatus(S.page, 60000);
    c.ok(w.ok, 'the playable reaches status ready: ' + JSON.stringify(w.state));
    const calls = await S.calls();
    const ready = calls.find((x) => x.api === 'host:ready');
    c.ok(!!ready, 'the mock host fired ready');
    const dom = await S.dom();
    c.ok(dom.length > 0, 'the page touched the DOM after ready (' + dom.length + ' accesses recorded)');
    if (ready && dom.length) {
      c.ok(dom[0].t >= ready.t, `first DOM access (${dom[0].api}) is not before the host's ready (${dom[0].t - ready.t} ms after it)`);
      c.eq(dom.filter((e) => e.mraid === 'loading').map((e) => e.api), [], 'every DOM access happened with mraid.getState() != loading');
    }
    const al = calls.filter((x) => x.api === 'ALPlayableAnalytics.trackEvent').map((x) => x.args[0]);
    const order = ['LOADING', 'LOADED', 'DISPLAYED'].map((n) => al.indexOf(n));
    c.ok(order.every((i) => i >= 0) && order[0] < order[1] && order[1] < order[2], 'analytics: LOADING, LOADED, DISPLAYED in this order, got ' + JSON.stringify(al));
    c.eq(calls.filter((x) => /@loading$/.test(x.api)).map((x) => x.api), [], 'no MRAID method was called while loading');
    const info = await S.page.evaluate(() => JSON.parse(JSON.stringify(window.__playable.adapter.info)));
    c.eq([info.policy.domAfterSdkReady, info.sdkReady, info.sdk], [true, true, 'mraid'], 'adapter info: policy.domAfterSdkReady, sdkReady, sdk');
    await S.page.evaluate(() => window.__playable.cta('api'));
    await sleep(200);
    const opens = (await S.calls()).filter((x) => x.api === 'mraid.open');
    c.eq(opens.map((x) => x.args), [[STORE.default]], 'one CTA -> mraid.open(store url) exactly once');
    noErrors(c, S);
    if (VERBOSE) console.log('     first DOM accesses:', show(dom));
  } finally { await S.close(); }
});

await scenario('applovin: no host at all (standalone preview) -> the DOM wait is bounded by sdkWaitMs and the ad still boots', async (c) => {
  const S = await open('applovin', 'none', {}, { sdkWaitMs: 500 });
  try {
    const w = await waitStatus(S.page, 60000);
    c.ok(w.ok, 'status ready without any host: ' + JSON.stringify(w.state));
    const dom = await S.dom();
    c.ok(dom.length > 0, 'the DOM is used after the wait');
    const t0 = await S.page.evaluate(() => window.__domT0);
    if (dom.length) c.ok(dom[0].t - t0 >= 450, `no DOM access during the first sdkWaitMs (first one after ${dom[0].t - t0} ms, ${dom[0].api})`);
    const info = await S.page.evaluate(() => JSON.parse(JSON.stringify(window.__playable.adapter.info)));
    c.eq([info.sdkReady, info.policy.domAfterSdkReady], [false, true], 'adapter info: sdkReady false (standalone), policy flag on');
    noErrors(c, S);
  } finally { await S.close(); }
});

await scenario('applovin: a host that never answers ready -> bounded by sdkReadyTimeoutMs, the ad boots anyway and never calls MRAID while loading', async (c) => {
  const S = await open('applovin', 'applovin', { loadMs: 600000 }, { sdkReadyTimeoutMs: 1500 });
  try {
    const w = await waitStatus(S.page, 60000);
    c.ok(w.ok, 'status ready although the host never said ready: ' + JSON.stringify(w.state));
    const dom = await S.dom();
    const t0 = await S.page.evaluate(() => window.__domT0);
    if (dom.length) c.ok(dom[0].t - t0 >= 1400, `the entry waited for the SDK up to sdkReadyTimeoutMs (first DOM access after ${dom[0].t - t0} ms)`);
    else c.ok(false, 'DOM accesses expected after the timeout');
    c.eq((await S.calls()).filter((x) => /@loading$/.test(x.api)).map((x) => x.api), [], 'no MRAID method was called while loading');
    noErrors(c, S);
  } finally { await S.close(); }
});

await scenario('unity (control): the entry does not wait for MRAID ready, the page boots while the host is still loading', async (c) => {
  const S = await open('unity', 'mraid3', { loadMs: 15000 });
  try {
    let dom = [];
    for (let i = 0; i < 60 && !dom.length; i++) { await sleep(200); dom = await S.dom(); }
    c.ok(dom.length > 0, 'DOM accesses within 12 s');
    if (dom.length) c.eq(dom[0].mraid, 'loading', `the first DOM access (${dom[0].api}) happened while mraid.getState() was loading: unity has no such rule`);
    const info = await S.page.evaluate(() => JSON.parse(JSON.stringify(window.__playable.adapter.info)));
    c.eq(info.policy.domAfterSdkReady, false, 'adapter info: policy flag off');
    noErrors(c, S);
  } finally { await S.close(); }
});

/* ------------------------------------------------------------------------------------------------------------------------------ result */

await BROWSER.close();
const fails = results.filter((c) => c.fail.length);
const nChecks = results.reduce((a, c) => a + c.n, 0);
console.log(`\n${results.length - fails.length}/${results.length} scenarios passed (${nChecks} checks)`);
process.exit(fails.length ? 1 : 0);
