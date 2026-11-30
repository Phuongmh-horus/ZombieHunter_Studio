// Playwright test of the in-ad network adapters (src/playable/ads.js) against mocks of every network's container that follow the documentation
// (pipeline/networks/mocks.mjs; docs/NETWORKS.md has the sources). For each profile of src/export/networks.js a minimal page is built EXACTLY like the exporter builds
// it (profile head -> preScript -> bundled adapter) and opened from a fake https origin; the container mock records what the adapter calls.
//
//   node pipeline/networks/test_adapters.mjs [--only mintegral] [--verbose]
//
// Not covered here (EXPORT's end-to-end test pipeline/export/test_export.mjs does it with real exports): double-click throttling, the game itself.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../tools/browser.mjs';
import { getNetwork, NETWORK_IDS } from '../../src/export/networks.js';
import { hostFor, HOSTS_OF, ORIGIN, AD_URL, HOST_URL, MRAID_URL, STORE, UA, DOC_GOOGLE_EXITAPI, DOC_TIKTOK_SDK } from './mocks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ONLY = (() => { const i = process.argv.indexOf('--only'); return i >= 0 ? process.argv[i + 1] : ''; })();
const VERBOSE = process.argv.includes('--verbose');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------------------------------------------------------------------------------------------------------------------------- tiny test kit */

class Checks {
  constructor(name) { this.name = name; this.fail = []; this.n = 0; }
  ok(c, m) { this.n++; if (!c) this.fail.push(m); return !!c; }
  eq(a, b, m) { return this.ok(JSON.stringify(a) === JSON.stringify(b), `${m}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
  has(arr, x, m) { return this.ok(arr.includes(x), `${m}: ${JSON.stringify(x)} not in ${JSON.stringify(arr)}`); }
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

/* ---------------------------------------------------------------------------------------------------------------------------------- bundle + pages */

let BUNDLE = '';
async function bundleAds() {
  const r = await build({ entryPoints: [path.join(ROOT, 'src/playable/ads.js')], bundle: true, format: 'iife', globalName: 'PL_ADS', target: 'es2019', minify: true, write: false, logLevel: 'silent' });
  BUNDLE = r.outputFiles[0].text;
}

const esc = (s) => String(s).replace(/<\/script/gi, '<\\/script');

/** the page of one export: same order as src/export/exporter.js (top, head, body, preScript, runtime, bodyEnd) */
function adPage(net, ad, { create = true, id } = {}) {
  const head = net.head(ad, {});
  let pre = net.preScript(ad, {});
  if (pre && !/^\s*<script/i.test(pre)) pre = `<script>${pre}</script>`;
  const end = net.bodyEnd(ad, {});
  const mk = `window.__create=function(a){return window.__adapter=PL_ADS.createAdapter(${JSON.stringify(id || net.id)},a||${JSON.stringify(ad)},window)};`;
  return `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>t</title>\n${head}\n</head>\n<body>\n<div id="app"></div>\n${pre}\n`
    + `<script>${esc(BUNDLE)}</script>\n<script>window.__probe={t0:performance.now(),dapiStandIn:!!(window.dapi&&window.dapi.isDemoDapi),mraid:typeof window.mraid,gameStart:typeof window.gameStart};${mk}${create ? 'window.__create();' : ''}</script>\n${end}\n</body>\n</html>\n`;
}

const BASE_AD = { storeUrls: STORE, sdkWaitMs: 400, sdkLateMs: 2500, demoDapiWaitMs: 500, sdkReadyTimeoutMs: 4000, viewableTimeoutMs: 600 };

let BROWSER = null;

/**
 * open the page of a profile against a host mock. -> session { page, t (frame of the playable), h (frame of the container = page), net, html, log, calls(), host(), adapter helpers }
 */
async function open({ id, host, hostOpts = {}, ad = {}, ua, create = true, adapterId }) {
  const net = getNetwork(id);
  const hm = hostFor(host || (HOSTS_OF[id] || ['none'])[0], hostOpts);
  const cfg = { ...BASE_AD, ...ad };
  const html = adPage(net, cfg, { create, id: adapterId });
  const ctx = await BROWSER.newContext({ viewport: { width: 480, height: 800 }, userAgent: ua === undefined ? UA.desktop : ua });
  const log = { requests: [], console: [], errors: [] };
  await ctx.addInitScript({ content: hm.init });
  const hostHtml = `<!DOCTYPE html><meta charset="utf-8"><body style="margin:0"><script>${hm.hostJs || ''}</script><iframe id="f" src="${AD_URL}" style="border:0;width:100%;height:100%"></iframe>`;
  await ctx.route('**/*', async (route) => {
    const url = route.request().url();
    if (!/^https?:/i.test(url)) { await route.continue(); return; }
    log.requests.push(url);
    if (url === AD_URL) { await route.fulfill({ status: 200, contentType: 'text/html', body: html }); return; }
    if (url === HOST_URL) { await route.fulfill({ status: 200, contentType: 'text/html', body: hostHtml }); return; }
    const s = hm.scripts.find((x) => x.url === url);
    if (s) { await route.fulfill({ status: 200, contentType: 'application/javascript', body: s.body }); return; }
    if (url === MRAID_URL) { await route.fulfill({ status: 200, contentType: 'application/javascript', body: '/* served by the MRAID host */' }); return; }
    await route.abort('blockedbyclient');
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') log.console.push(`[${t}] ${m.text()}`); });
  page.on('pageerror', (e) => log.errors.push(e.message));
  await page.goto(hm.framed ? HOST_URL : AD_URL);
  let t = page;
  if (hm.framed) {
    for (let i = 0; i < 100 && page.frames().length < 2; i++) await sleep(30);
    t = page.frames().find((f) => f !== page.mainFrame());
    for (let i = 0; i < 100; i++) { const ok = await t.evaluate(() => !!window.PL_ADS).catch(() => false); if (ok) break; await sleep(30); }
  }
  const S = {
    page, t, ctx, net, html, log, hm,
    /** calls recorded in the playable's frame and (framed) in the container frame, in call order */
    async calls() {
      const a = await t.evaluate(() => window.__calls || []).catch(() => []);
      const b = hm.framed ? await page.evaluate(() => window.__calls || []).catch(() => []) : [];
      return a.concat(b).sort((x, y) => x.seq - y.seq);
    },
    async apis(filter) { const c = await S.calls(); return c.map((x) => x.api).filter((x) => (filter ? filter(x) : !x.startsWith('host:'))); },
    async find(api) { return (await S.calls()).filter((x) => x.api === api); },
    info: () => t.evaluate(() => JSON.parse(JSON.stringify(window.__adapter.info))),
    ev: (fn, arg) => t.evaluate(fn, arg),
    host: (fn, arg) => (hm.framed ? page : t).evaluate(fn, arg),
    async close() { try { await ctx.close(); } catch (e) { /* ignore */ } },
  };
  return S;
}

const withSession = async (c, opts, fn) => { const S = await open(opts); try { await fn(S); } finally { await S.close(); } };
const noErrors = (c, S, what = '') => { c.eq(S.log.errors, [], 'page errors' + what); c.eq(S.log.console.filter((m) => !/ERR_BLOCKED_BY_CLIENT/.test(m)), [], 'console errors / warnings' + what); };
const settle = (ms = 250) => sleep(ms);

/* ---------------------------------------------------------------------------------------------------------------------------------- the documented CTA of every profile */

// what a CTA tap must call in a container that offers the documented API (exactly once), and with which arguments
const CTA = {
  generic: { api: 'window.open', args: (u) => [u, '_blank'] },
  mraid: { api: 'mraid.open', args: (u) => [u] },
  applovin: { api: 'mraid.open', args: (u) => [u] },
  unity: { api: 'mraid.open', args: (u) => [u] },
  ironsource: { api: 'dapi.openStoreUrl', args: () => [] },
  mintegral: { api: 'install', args: () => [0] },
  mintegral_zip: { api: 'install', args: () => [0] },
  vungle: { api: 'postMessage', args: () => ['download'] },
  liftoff: { api: 'Liftoff.open', args: () => [0] },
  facebook: { api: 'FbPlayableAd.onCTAClick', args: () => [0] },
  facebook_html: { api: 'FbPlayableAd.onCTAClick', args: () => [0] },
  google: { api: 'ExitApi.exit', args: () => [0] },
  tiktok: { api: 'openAppStore', args: () => [0] },
  moloco: { api: 'FbPlayableAd.onCTAClick', args: () => [0] },
  inmobi: { api: 'mraid.open', args: (u) => [u] },
};
// profiles whose documented auto-redirect policy forbids automatic CTAs (the adapter must refuse them)
const FORBIDS_AUTO = new Set(['mraid', 'applovin', 'unity', 'ironsource', 'vungle', 'liftoff', 'tiktok', 'moloco', 'inmobi']);
const CTA_PROFILES = NETWORK_IDS;

/* ---------------------------------------------------------------------------------------------------------------------------------- scenarios */

async function ctaScenarios() {
  for (const id of CTA_PROFILES) {
    const want = CTA[id];
    const host = HOSTS_OF[id][0];
    await scenario(`${id}: documented CTA call, exactly once, per platform (${host})`, async (c) => {
      for (const [plat, ua, url] of [['desktop', UA.desktop, STORE.default], ['android', UA.android, STORE.android], ['ios', UA.ios, STORE.ios]]) {
        await withSession(c, { id, host, ua }, async (S) => {
          await settle(300);                                              // container ready (and, where documented, viewable)
          await S.ev(() => window.__adapter.ready());
          await S.ev(() => window.__adapter.gate());
          const before = (await S.calls()).length;
          const ret = await S.ev(() => window.__adapter.cta('button'));
          await settle(plat === 'ios' && id === 'vungle' ? 100 : 80);
          const calls = (await S.calls()).slice(before).filter((x) => !x.api.startsWith('host:'));
          const main = calls.filter((x) => x.api === want.api);
          c.eq(main.length, 1, `${plat}: number of '${want.api}' calls`);
          if (main.length === 1) c.eq(main[0].args, want.args(url), `${plat}: arguments of ${want.api}`);
          c.ok(ret === true, `${plat}: cta() returns true`);
          if (want.api !== 'window.open') c.eq(calls.filter((x) => x.api === 'window.open').length, 0, `${plat}: window.open must not be used when the network API exists`);
          if (id === 'applovin') c.eq(calls.map((x) => x.api + ':' + (x.args[0] || '')).filter((x) => x.startsWith('ALPlayableAnalytics')), ['ALPlayableAnalytics.trackEvent:CTA_CLICKED'], `${plat}: AppLovin CTA_CLICKED event`);
          if (plat === 'desktop') noErrors(c, S, ` (${id})`);
        });
      }
    });

    await scenario(`${id}: no container -> window.open(storeUrl) fallback`, async (c) => {
      await withSession(c, { id, host: 'none', ua: UA.android }, async (S) => {
        const ret = await S.ev(() => window.__adapter.cta('button'));      // before the SDK wait ended: queued, then answered by the fallback
        await S.ev(() => window.__adapter.sdkReady);
        await settle(150);
        const opens = await S.find('window.open');
        c.eq(opens.length, 1, 'window.open calls');
        if (opens[0]) c.eq(opens[0].args, [STORE.android, '_blank'], 'window.open arguments');
        c.ok(ret === true, 'cta() accepted');
        const info = await S.info();
        if (info.family === 'mraid' || info.family === 'dapi') c.eq(info.sdkReady, false, 'handshake networks: sdkReady false without a container');
        else c.eq(info.sdkReady, true, 'bridge / postMessage / generic: nothing to wait for, sdkReady true');
        noErrors(c, S, ` (${id})`);
      });
    });

    await scenario(`${id}: automatic CTA sources (${FORBIDS_AUTO.has(id) ? 'forbidden -> refused' : 'allowed / discouraged -> let through'})`, async (c) => {
      await withSession(c, { id, host }, async (S) => {
        await settle(300);
        await S.ev(() => window.__adapter.gate());
        const sources = ['auto', 'interactions', 'end'];
        const before = (await S.calls()).length;
        const rets = [];
        for (const s of sources) rets.push(await S.ev((x) => window.__adapter.cta(x), s));
        await settle(60);
        const calls = (await S.calls()).slice(before).filter((x) => !x.api.startsWith('host:') && x.api !== 'ALPlayableAnalytics.trackEvent');
        const info = await S.info();
        if (FORBIDS_AUTO.has(id)) {
          c.eq(rets, [false, false, false], 'cta(auto|interactions|end) refused');
          c.eq(calls.length, 0, 'no store call for automatic sources');
          c.eq(info.counts.ctaBlocked, 3, 'ctaBlocked counter');
          const forced = await S.ev(() => { window.__adapter.cfg.forceAutoCta = true; return window.__adapter.cta('auto'); });
          c.ok(forced === true, 'forceAutoCta lets the call through');
        } else {
          c.eq(rets, [true, true, true], 'cta(auto|interactions|end) accepted');
          c.ok(calls.length >= 3, 'the store API was called for each automatic source');
        }
        const user = await S.ev(() => window.__adapter.cta('endcard'));
        c.ok(user === true, 'a user driven source is never refused');
      });
    });
  }
}

/** state loading -> ready: nothing may be called before the host says ready (queue), viewability gating, events */
async function mraidScenarios() {
  await scenario('mraid: CTA before "ready" is queued, never sent while the state is loading', async (c) => {
    await withSession(c, { id: 'mraid', host: 'mraid-tag', hostOpts: { loadMs: 250 } }, async (S) => {
      c.ok(S.log.requests.includes(MRAID_URL), '<script src="mraid.js"> was requested (host serves it)');
      const st0 = await S.ev(() => window.mraid && window.mraid.getState());
      c.eq(st0, 'loading', 'state right after the page ran');
      const r = await S.ev(() => window.__adapter.cta('button'));
      c.ok(r === true, 'cta() accepted (queued)');
      await settle(60);
      c.eq((await S.apis((a) => a.startsWith('mraid.'))), [], 'no MRAID method called while loading');
      await settle(350);
      const o = await S.find('mraid.open');
      c.eq(o.length, 1, 'mraid.open called once after ready');
      c.eq(o[0] && o[0].args, [STORE.default], 'open(url)');
      c.eq((await S.find('mraid.open@loading')).length, 0, 'no open attempt while loading');
      const info = await S.info();
      c.eq([info.sdk, info.sdkReady, info.sdkVersion], ['mraid', true, '3.0'], 'info');
    });
  });

  for (const kind of ['mraid2', 'mraid3']) {
    await scenario(`mraid (${kind}): viewable gating, viewableChange / exposureChange / audioVolumeChange, hidden state`, async (c) => {
      await withSession(c, { id: 'mraid', host: kind, hostOpts: { startViewable: false } }, async (S) => {
        await S.ev(() => window.__adapter.sdkReady);                       // the host answered 'ready' (and reported the initial viewability)
        const seen = await S.ev(() => { window.__v = []; window.__au = []; window.__adapter.onViewable((v) => window.__v.push(v)); window.__adapter.onAudio((on, x) => window.__au.push([on, x.volume])); return true; });
        c.ok(seen, 'listeners registered');
        const gate = await S.ev(() => Promise.race([window.__adapter.gate().then(() => 'open'), new Promise((r) => setTimeout(() => r('pending'), 300))]));
        c.eq(gate, 'pending', 'gate waits while the host reports the ad as not viewable');
        await S.host(() => window.__host.viewable(true));
        const g2 = await S.ev(() => Promise.race([window.__adapter.gate().then(() => 'open'), new Promise((r) => setTimeout(() => r('pending'), 500))]));
        c.eq(g2, 'open', 'gate opens on viewableChange(true)');
        c.eq(await S.ev(() => window.__adapter.isViewable()), true, 'isViewable');
        await S.host(() => window.__host.viewable(false));
        c.eq(await S.ev(() => window.__adapter.isViewable()), false, 'isViewable after viewableChange(false)');
        await S.host(() => window.__host.viewable(true));
        c.eq(await S.ev(() => window.__v), [true, false, true], 'onViewable callbacks (each change once, also with exposureChange + viewableChange)');
        await S.host(() => window.__host.volume(0));
        await S.host(() => window.__host.volume(80));
        const au = await S.ev(() => window.__au);
        if (kind === 'mraid3') c.eq(au, [[false, 0], [true, 0.8]], 'audioVolumeChange (MRAID 3.0): 0 mutes, 80 % unmutes');
        else c.eq(au, [], 'MRAID 2.0 has no audioVolumeChange');
        await S.host(() => window.__host.close());
        c.eq(await S.ev(() => window.__adapter.isViewable()), false, "stateChange('hidden') = not viewable");
        noErrors(c, S);
      });
    });
  }

  await scenario('mraid: getAudioVolume() (non-standard, offered by some hosts) is read at ready', async (c) => {
    for (const [v, vol, muted] of [[0, 0, true], [1, 1, false], [50, 0.5, false], [false, 0, true], [true, 1, false]]) {
      await withSession(c, { id: 'mraid', host: 'mraid3', hostOpts: { audioVolume: v } }, async (S) => {
        await S.ev(() => window.__adapter.sdkReady);
        const info = await S.info();
        c.eq([info.volume, info.muted], [vol, muted], `getAudioVolume() = ${JSON.stringify(v)}`);
      });
    }
  });

  await scenario('mraid: audioVolumeChange(null) means unknown, not muted', async (c) => {
    await withSession(c, { id: 'mraid', host: 'mraid3' }, async (S) => {
      await settle(200);
      await S.ev(() => { window.__au = []; window.__adapter.onAudio((on) => window.__au.push(on)); });
      await S.host(() => window.__host.volume(null));
      c.eq(await S.ev(() => window.__au), [], 'null does not mute');
      c.eq((await S.info()).volume, null, 'info.volume');
    });
  });

  await scenario('unity: the playable starts only after viewableChange (documented), with a timeout when the host never says', async (c) => {
    await withSession(c, { id: 'unity', host: 'mraid3', hostOpts: { startViewable: false }, ad: { viewableTimeoutMs: 700 } }, async (S) => {
      const t0 = Date.now();
      const r = await S.ev(() => window.__adapter.gate().then(() => 'open'));
      const dt = Date.now() - t0;
      c.eq(r, 'open', 'gate resolved by the timeout');
      c.ok(dt >= 450, `gate waited for viewability (${dt} ms)`);
      c.eq(await S.ev(() => window.__adapter.isViewable()), false, 'still not viewable (the entry keeps the game paused)');
    });
    await withSession(c, { id: 'unity', host: 'mraid3', hostOpts: { startViewable: false }, ad: { viewableTimeoutMs: 5000 } }, async (S) => {
      await S.ev(() => { window.__done = false; window.__adapter.gate().then(() => { window.__done = true; }); });
      await settle(300);
      c.eq(await S.ev(() => window.__done), false, 'gate pending');
      await S.host(() => window.__host.viewable(true));
      await settle(100);
      c.eq(await S.ev(() => window.__done), true, 'gate open after viewableChange(true)');
    });
  });

  await scenario('mraid: a host that injects its bridge late is still attached (standalone first, upgrade later)', async (c) => {
    await withSession(c, { id: 'unity', host: 'none', ad: { sdkWaitMs: 200, sdkLateMs: 3000 } }, async (S) => {
      await S.ev(() => window.__adapter.sdkReady);
      c.eq((await S.info()).sdkReady, false, 'declared standalone after sdkWaitMs');
      await S.ev(() => {
        // the host defines the bridge only now
        const L = {};
        window.mraid = { getState: () => 'default', getVersion: () => '3.0', isViewable: () => true, getPlacementType: () => 'interstitial',
          addEventListener: (e, f) => { (L[e] = L[e] || []).push(f); }, removeEventListener() {}, open: (u) => window.__rec('mraid.open', u) };
        window.__fire = (e, ...a) => (L[e] || []).forEach((f) => f(...a));
      });
      await settle(600);
      const info = await S.info();
      c.eq([info.sdk, info.sdkReady, info.sdkState], ['mraid', true, 'ready-late'], 'late attach');
      await S.ev(() => window.__adapter.cta('button'));
      c.eq((await S.find('mraid.open')).length, 1, 'mraid.open used after the late attach');
      await S.ev(() => { window.__v = []; window.__adapter.onViewable((v) => window.__v.push(v)); window.__fire('viewableChange', false); });
      c.eq(await S.ev(() => window.__v), [false], 'viewableChange honoured');
    });
  });
}

async function appLovinScenarios() {
  const names = (calls) => calls.filter((x) => x.api === 'ALPlayableAnalytics.trackEvent').map((x) => x.args[0]);
  await scenario('applovin: ALPlayableAnalytics sequence of a won run', async (c) => {
    await withSession(c, { id: 'applovin', host: 'applovin' }, async (S) => {
      await settle(250);
      await S.ev(async () => { await window.__adapter.ready(); await window.__adapter.gate(); });
      await S.ev(() => { window.__adapter.start(); window.__adapter.progress(0.1); window.__adapter.progress(0.3); window.__adapter.progress(0.6); window.__adapter.progress(0.8); window.__adapter.progress(0.9); });
      await S.ev(() => { window.__adapter.end(true); window.__adapter.endCard(true); window.__adapter.cta('button'); });
      await settle(80);
      const calls = await S.calls();
      c.eq(names(calls), ['LOADING', 'LOADED', 'DISPLAYED', 'CHALLENGE_STARTED', 'CHALLENGE_PASS_25', 'CHALLENGE_PASS_50', 'CHALLENGE_PASS_75', 'CHALLENGE_SOLVED', 'ENDCARD_SHOWN', 'CTA_CLICKED'], 'events in order, each once');
      const i1 = calls.findIndex((x) => x.args[0] === 'CTA_CLICKED'), i2 = calls.findIndex((x) => x.api === 'mraid.open');
      c.ok(i1 >= 0 && i2 > i1, 'mraid.open follows CTA_CLICKED');
      noErrors(c, S);
    });
  });
  await scenario('applovin: lost run, retry, failure events', async (c) => {
    await withSession(c, { id: 'applovin', host: 'applovin' }, async (S) => {
      await settle(250);
      await S.ev(async () => { await window.__adapter.ready(); await window.__adapter.gate(); window.__adapter.start(); window.__adapter.progress(0.3); window.__adapter.end(false); window.__adapter.endCard(false); window.__adapter.retry(); window.__adapter.progress(0.3); });
      const n = names(await S.calls());
      c.eq(n, ['LOADING', 'LOADED', 'DISPLAYED', 'CHALLENGE_STARTED', 'CHALLENGE_PASS_25', 'CHALLENGE_FAILED', 'ENDCARD_SHOWN', 'CHALLENGE_RETRY', 'CHALLENGE_PASS_25'], 'events');
    });
  });
  await scenario('applovin: DISPLAYED waits until the ad is viewable; LOADING precedes LOADED', async (c) => {
    await withSession(c, { id: 'applovin', host: 'applovin', hostOpts: { startViewable: false } }, async (S) => {
      await settle(250);
      await S.ev(() => window.__adapter.ready());
      c.eq(names(await S.calls()), ['LOADING', 'LOADED'], 'no DISPLAYED while not viewable');
      await S.host(() => window.__host.viewable(true));
      c.eq(names(await S.calls()), ['LOADING', 'LOADED', 'DISPLAYED'], 'DISPLAYED after viewableChange');
    });
  });
  await scenario('applovin: the adapter does not reference the DOM before the MRAID ready event (creative-types page: "Do not execute any JavaScript code that modifies or references the DOM until the MRAID ready event fires")', async (c) => {
    // instrument `document` before the adapter exists, then create it: every access is stamped with the MRAID state at that moment
    const spy = () => {
      window.__dom = [];
      const st = () => (window.mraid ? window.mraid.getState() : 'no-mraid');
      const add = document.addEventListener.bind(document);
      document.addEventListener = function (t) { window.__dom.push({ api: 'addEventListener', type: t, state: st(), t: Math.round(performance.now()) }); return add.apply(null, arguments); };
      const d = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
      Object.defineProperty(document, 'visibilityState', { get() { window.__dom.push({ api: 'visibilityState', state: st(), t: Math.round(performance.now()) }); return d.get.call(document); }, configurable: true });
      window.__create();
    };
    await withSession(c, { id: 'applovin', host: 'applovin', hostOpts: { loadMs: 450 }, create: false }, async (S) => {
      await S.ev(spy);
      await settle(150);
      c.eq(await S.ev(() => window.__dom.length), 0, 'no document access while the host is still loading');
      await settle(600);
      const dom = await S.ev(() => window.__dom);
      c.ok(dom.length > 0, 'the page-visibility listeners are attached after ready');
      c.ok(dom.every((x) => x.state === 'default'), 'every access happened after the MRAID state left "loading": ' + JSON.stringify(dom));
      c.eq((await S.info()).policy.domAfterSdkReady, true, 'info.policy.domAfterSdkReady tells the entry to await adapter.sdkReady');
      noErrors(c, S);
    });
    await withSession(c, { id: 'applovin', host: 'none', create: false }, async (S) => {      // no host at all: after sdkWaitMs (400 ms in this test) the adapter is standalone and may use the page
      await S.ev(spy);
      await settle(150);
      c.eq(await S.ev(() => window.__dom.length), 0, 'standalone: still nothing before sdkWaitMs');
      await settle(700);
      c.ok((await S.ev(() => window.__dom.length)) > 0, 'standalone: the listeners are attached once the wait is over');
    });
    await withSession(c, { id: 'unity', host: 'mraid3', create: false }, async (S) => {         // control: the other networks do not defer
      await S.ev(spy);
      c.ok((await S.ev(() => window.__dom.length)) > 0, 'unity: the page watcher is attached at once');
      c.eq((await S.info()).policy.domAfterSdkReady, false, 'unity: policy flag off');
    });
  });
  await scenario('applovin: no ALPlayableAnalytics (preview): nothing thrown, nothing defined by the page; analytics:false sends nothing', async (c) => {
    await withSession(c, { id: 'applovin', host: 'mraid2' }, async (S) => {
      await settle(250);
      await S.ev(async () => { await window.__adapter.ready(); window.__adapter.start(); window.__adapter.end(true); });
      c.eq(await S.ev(() => typeof window.ALPlayableAnalytics), 'undefined', 'the page must not define ALPlayableAnalytics (AppLovin: "Do not define ALPlayableAnalytics")');
      noErrors(c, S);
      c.eq((await S.info()).errors, [], 'adapter errors');
    });
    await withSession(c, { id: 'applovin', host: 'applovin', ad: { analytics: false } }, async (S) => {
      await settle(250);
      await S.ev(async () => { await window.__adapter.ready(); window.__adapter.start(); window.__adapter.end(true); window.__adapter.cta('button'); });
      c.eq(names(await S.calls()), [], 'analytics:false');
    });
  });
  await scenario('applovin: events sent late (SDK object appears after the adapter) are flushed in order', async (c) => {
    await withSession(c, { id: 'applovin', host: 'mraid2' }, async (S) => {
      await settle(250);
      await S.ev(async () => { await window.__adapter.ready(); });
      await S.ev(() => { window.ALPlayableAnalytics = { trackEvent: (n) => window.__rec('ALPlayableAnalytics.trackEvent', n) }; window.__adapter.start(); });
      c.eq(names(await S.calls()), ['LOADING', 'LOADED', 'DISPLAYED', 'CHALLENGE_STARTED'], 'queued events then the new one');
    });
  });
}

async function ironSourceScenarios() {
  await scenario('ironsource: the head carries the DAPI bootstrap (stand-in) and the mraid.js tag; the runtime is not needed to define window.dapi', async (c) => {
    await withSession(c, { id: 'ironsource', host: 'none', create: false, ad: {} }, async (S) => {
      const d = await S.ev(() => ({ demo: !!(window.dapi && window.dapi.isDemoDapi), ready: window.dapi && window.dapi.isReady(), add: typeof (window.dapi && window.dapi.addEventListener) }));
      c.eq(d, { demo: true, ready: false, add: 'function' }, 'stand-in');
      c.ok(S.html.includes('<script src="mraid.js"></script>'), 'mraid.js tag present (protocol both)');
    });
  });

  await scenario('ironsource (dapi container): bootstrap handshake -> real dapi replaces the stand-in -> ready -> viewable / audio -> openStoreUrl', async (c) => {
    await withSession(c, { id: 'ironsource', host: 'ironsource-dapi', hostOpts: { readyMs: 200, startViewable: true } }, async (S) => {
      await S.ev(() => { window.__v = []; window.__au = []; window.__adapter.onViewable((v) => window.__v.push(v)); window.__adapter.onAudio((on, x) => window.__au.push([on, x.volume])); });
      c.eq(await S.ev(() => window.__probe.dapiStandIn), true, 'at creation (before the container answered) window.dapi is the bootstrap stand-in');
      const r = await S.ev(() => Promise.race([window.__adapter.sdkReady, new Promise((x) => setTimeout(() => x('timeout'), 3000))]));
      c.eq(r, true, 'sdkReady resolved true (the real dapi answered)');
      const info = await S.info();
      c.eq([info.sdk, info.sdkReady, info.sdkState], ['dapi', true, 'ready'], 'info');
      c.eq(await S.ev(() => !!window.dapi.isDemoDapi), false, 'window.dapi was replaced by the real object');
      const names = (await S.apis()).filter((a) => !a.startsWith('window.'));
      c.eq(names.filter((a) => a === 'postMessage').length >= 1, true, 'the stand-in asked the container (postMessage)');
      await S.host(() => window.__host.viewable(false));
      await S.host(() => window.__host.viewable(true));
      c.eq(await S.ev(() => window.__v), [false, true], 'dapi viewableChange -> onViewable');
      await S.host(() => window.__host.volume(0));
      await S.host(() => window.__host.volume(1));
      c.eq(await S.ev(() => window.__au), [[false, 0], [true, 1]], 'dapi audioVolumeChange -> onAudio');
      await S.ev(() => window.__adapter.cta('button'));
      c.eq((await S.find('dapi.openStoreUrl')).length, 1, 'dapi.openStoreUrl once');
      c.eq((await S.find('window.open')).length, 0, 'no window.open');
      noErrors(c, S);
    });
  });

  await scenario('ironsource (dapi container): the gate waits for the real dapi (and viewability), a CTA before it is queued', async (c) => {
    await withSession(c, { id: 'ironsource', host: 'ironsource-dapi', hostOpts: { readyMs: 500, startViewable: false, answerMs: 100 }, ad: { viewableTimeoutMs: 8000, sdkReadyTimeoutMs: 8000 } }, async (S) => {
      await S.ev(() => { window.__done = false; window.__adapter.gate().then(() => { window.__done = true; }); window.__adapter.cta('button'); });
      await settle(300);
      c.eq(await S.ev(() => window.__done), false, 'gate pending before the dapi is ready');
      c.eq((await S.find('dapi.openStoreUrl')).length, 0, 'CTA queued');
      await settle(700);
      c.eq(await S.ev(() => window.__done), false, 'gate pending while the dapi says not viewable');
      await S.host(() => window.__host.viewable(true));
      await settle(100);
      c.eq(await S.ev(() => window.__done), true, 'gate open once viewable');
      c.eq((await S.find('dapi.openStoreUrl')).length, 1, 'queued CTA delivered once');
    });
  });

  await scenario('ironsource (stand-in only): the container never answers -> standalone after demoDapiWaitMs, CTA falls back to window.open', async (c) => {
    await withSession(c, { id: 'ironsource', host: 'ironsource-standin', ua: UA.ios, ad: { demoDapiWaitMs: 400 } }, async (S) => {
      await S.ev(() => window.__adapter.gate());
      const info = await S.info();
      const at = info.calls.find((x) => x.api === 'dapi:standin');
      const dt = at ? at.t - (await S.ev(() => window.__probe.t0)) : -1;
      c.ok(dt >= 350 && dt < 2500, `standalone declared after demoDapiWaitMs = 400 ms (${Math.round(dt)} ms after creation)`);
      c.eq([info.sdk, info.sdkReady], ['dapi-standin', false], 'info');
      await S.ev(() => window.__adapter.cta('button'));
      c.eq((await S.find('window.open')).map((x) => x.args), [[STORE.ios, '_blank']], 'window.open(iOS store URL)');
      noErrors(c, S);
    });
  });

  await scenario('ironsource (MRAID exchange): MRAID wins over the stand-in; CTA uses mraid.open', async (c) => {
    await withSession(c, { id: 'ironsource', host: 'ironsource-mraid' }, async (S) => {
      await S.ev(() => window.__adapter.gate());
      const info = await S.info();
      c.eq([info.sdk, info.sdkReady], ['mraid', true], 'info');
      await S.ev(() => window.__adapter.cta('button'));
      c.eq((await S.find('mraid.open')).map((x) => x.args), [[STORE.default]], 'mraid.open');
      c.eq((await S.find('window.open')).length, 0, 'no window.open');
    });
  });

  await scenario('ironsource: protocol option narrows the head (dapi only / mraid only)', async (c) => {
    const n = getNetwork('ironsource');
    const dapiOnly = n.head({ ironsource: { protocol: 'dapi' } }), mraidOnly = n.head({ ironsource: { protocol: 'mraid' } }), both = n.head({});
    c.ok(!dapiOnly.includes('mraid.js') && dapiOnly.includes('DAPI_SERVICE'), 'dapi only');
    c.ok(mraidOnly.includes('mraid.js') && !mraidOnly.includes('DAPI_SERVICE'), 'mraid only');
    c.ok(both.includes('mraid.js') && both.includes('DAPI_SERVICE'), 'both');
  });
}

async function mintegralScenarios() {
  for (const id of ['mintegral', 'mintegral_zip']) {
    await scenario(`${id}: gameReady -> host gameStart; gameEnd once; install on CTA; gameClose = not viewable`, async (c) => {
      await withSession(c, { id, host: 'mintegral' }, async (S) => {
        c.eq(await S.ev(() => [typeof window.gameStart, typeof window.gameClose]), ['function', 'function'], 'the page defines gameStart / gameClose');
        await S.ev(() => { window.__v = []; window.__adapter.onViewable((v) => window.__v.push(v)); });
        await S.ev(() => { window.__adapter.ready(); });
        await settle(150);
        await S.ev(() => { window.__adapter.start(); window.__adapter.end(true); window.__adapter.end(false); window.__adapter.endCard(true); window.__adapter.cta('button'); });
        await settle(60);
        c.eq(await S.apis(), ['gameReady', 'gameEnd', 'install'], 'call order: gameReady, gameEnd (once), install');
        c.eq((await S.find('install'))[0].args, [0], 'install() takes no argument');
        c.eq((await S.find('window.open')).length, 0, 'no window.open');
        await S.ev(() => window.gameClose());
        c.eq(await S.ev(() => [window.__adapter.isViewable(), window.__v]), [false, [false]], 'gameClose -> not viewable');
        await S.ev(() => window.gameStart());
        c.eq(await S.ev(() => window.__adapter.isViewable()), true, 'gameStart -> viewable again');
        noErrors(c, S);
      });
    });
  }
  await scenario('mintegral: events fired by the SDK before the adapter exists are replayed', async (c) => {
    await withSession(c, { id: 'mintegral', host: 'mintegral', create: false }, async (S) => {
      await S.ev(() => { window.gameClose(); });
      await S.ev(() => { window.__create(); });
      c.eq(await S.ev(() => window.__adapter.isViewable()), false, 'gameClose before creation is not lost');
    });
  });
  await scenario('mintegral: no install() -> mraid.open fallback, else window.open; gameStart / gameClose stay defined', async (c) => {
    await withSession(c, { id: 'mintegral', host: 'mintegral', hostOpts: { noInstall: true } }, async (S) => {
      await S.ev(() => window.__adapter.cta('button'));
      c.eq((await S.apis()).filter((a) => a !== 'gameReady'), ['gameEnd', 'window.open'], 'gameEnd (the experience is over), then the window.open fallback');
    });
  });
  await scenario('mintegral: automatic CTA is allowed but logged as discouraged', async (c) => {
    await withSession(c, { id: 'mintegral', host: 'mintegral' }, async (S) => {
      await S.ev(() => window.__adapter.cta('auto'));
      c.eq((await S.find('install')).length, 1, 'install called');
      const info = await S.info();
      c.ok(info.calls.some((x) => x.api === 'cta:auto-discouraged'), 'logged');
    });
  });
  await scenario('mintegral: standalone (no SDK) -> the gate opens at once; the loading is never gated on the host', async (c) => {
    await withSession(c, { id: 'mintegral', host: 'none' }, async (S) => {
      const t0 = Date.now();
      await S.ev(() => window.__adapter.gate());
      c.ok(Date.now() - t0 < 300, 'gate opened fast');
    });
  });
  await scenario('mintegral: after gameReady() the playable waits for the SDK call gameStart() (timeout when the container never calls it)', async (c) => {
    await withSession(c, { id: 'mintegral', host: 'mintegral', hostOpts: { autoStart: false }, ad: { viewableTimeoutMs: 700 } }, async (S) => {
      await S.ev(() => { window.__done = null; window.__adapter.ready(); window.__adapter.gate().then(() => { window.__done = Date.now(); }); window.__t0 = Date.now(); });
      await settle(300);
      c.eq(await S.ev(() => window.__done), null, 'gate pending: no gameStart yet');
      await S.ev(() => window.gameStart());
      await settle(60);
      c.ok(await S.ev(() => window.__done !== null), 'gameStart() opens the gate');
      c.eq(await S.ev(() => window.__adapter.isViewable()), true, 'viewable');
    });
    await withSession(c, { id: 'mintegral', host: 'mintegral', hostOpts: { autoStart: false }, ad: { viewableTimeoutMs: 500 } }, async (S) => {
      const dt = await S.ev(async () => { const t0 = Date.now(); window.__adapter.ready(); await window.__adapter.gate(); return Date.now() - t0; });
      c.ok(dt >= 400 && dt < 2000, `a container that never calls gameStart does not hang the ad (${dt} ms)`);
      c.eq(await S.ev(() => window.__adapter.isViewable()), true, 'still viewable (unknown = viewable)');
    });
    await withSession(c, { id: 'mintegral', host: 'mintegral', hostOpts: { autoStart: true } }, async (S) => {
      const dt = await S.ev(async () => { const t0 = Date.now(); window.__adapter.ready(); await window.__adapter.gate(); return Date.now() - t0; });
      c.ok(dt < 400, `gameStart() arrived right after gameReady() (${dt} ms)`);
    });
  });
  await scenario('mintegral: a CTA before the end finishes the experience first (gameEnd, then install), gameEnd only once', async (c) => {
    await withSession(c, { id: 'mintegral', host: 'mintegral' }, async (S) => {
      await S.ev(() => { window.__adapter.ready(); window.__adapter.cta('button'); window.__adapter.end(true); window.__adapter.cta('button'); });
      c.eq(await S.apis(), ['gameReady', 'gameEnd', 'install', 'install'], 'gameEnd precedes the first install and is not repeated');
    });
  });
}

async function vungleScenarios() {
  await scenario('vungle: complete once on the first end; download on tap, never together with complete', async (c) => {
    await withSession(c, { id: 'vungle', host: 'vungle' }, async (S) => {
      c.ok(S.html.includes("parent.postMessage('download','*')") && S.html.includes("parent.postMessage('complete','*')"), "the page contains the literal parent.postMessage('download','*') the Creative Verifier looks for");
      await S.ev(() => { window.__adapter.ready(); window.__adapter.start(); window.__adapter.end(true); window.__adapter.end(false); window.__adapter.cta('button'); });
      await settle(900);
      const msgs = (await S.calls()).filter((x) => x.api === 'postMessage');
      c.eq(msgs.map((x) => x.args[0]), ['complete', 'download'], 'messages: complete (once), then download');
      if (msgs.length === 2) c.ok(msgs[1].t - msgs[0].t >= 400, `download is at least 400 ms after complete (${msgs[1].t - msgs[0].t} ms)`);
      noErrors(c, S);
    });
    await withSession(c, { id: 'vungle', host: 'vungle' }, async (S) => {
      await S.ev(() => { window.__adapter.cta('button'); });
      await settle(80);
      c.eq((await S.calls()).filter((x) => x.api === 'postMessage').map((x) => x.args[0]), ['download'], 'a tap before the end sends download at once');
      c.eq((await S.find('window.open')).length, 0, 'no window.open');
    });
  });
  await scenario('vungle: ad-event-pause / ad-event-resume pause and resume', async (c) => {
    await withSession(c, { id: 'vungle', host: 'vungle' }, async (S) => {
      await S.ev(() => { window.__v = []; window.__adapter.onViewable((v) => window.__v.push(v)); });
      await S.host(() => window.__host.pause());
      c.eq(await S.ev(() => window.__adapter.isViewable()), false, 'paused');
      await S.host(() => window.__host.resume());
      c.eq(await S.ev(() => [window.__adapter.isViewable(), window.__v]), [true, [false, true]], 'resumed');
    });
  });
  await scenario('vungle: events fired by the container before the runtime existed are replayed', async (c) => {
    await withSession(c, { id: 'vungle', host: 'vungle', create: false }, async (S) => {
      await S.host(() => window.__host.pause());
      await S.ev(() => window.__create());
      c.eq(await S.ev(() => window.__adapter.isViewable()), false, 'pause before creation is not lost');
    });
  });
  await scenario('vungle: not framed (no container) -> window.open fallback; the profile is a flat zip with index.html', async (c) => {
    await withSession(c, { id: 'vungle', host: 'none' }, async (S) => {
      await S.ev(() => window.__adapter.cta('button'));
      c.eq((await S.find('window.open')).length, 1, 'window.open');
    });
    const n = getNetwork('vungle');
    c.eq([n.output, n.zipLayout.main], ['zip', 'index.html'], 'profile layout');
  });
}

async function livenessScenarios() {
  await scenario('liftoff: Liftoff.open after ready (queued before), mraid.open without Liftoff; viewable check at ready', async (c) => {
    await withSession(c, { id: 'liftoff', host: 'liftoff', hostOpts: { loadMs: 250 } }, async (S) => {
      await S.ev(() => window.__adapter.cta('button'));
      await settle(80);
      c.eq((await S.apis()).filter((a) => a !== 'window.open'), [], 'nothing before ready');
      await settle(350);
      c.eq(await S.apis(), ['Liftoff.open'], 'Liftoff.open once after ready');
    });
    await withSession(c, { id: 'liftoff', host: 'liftoff', hostOpts: { noLiftoff: true } }, async (S) => {
      await settle(200);
      await S.ev(() => window.__adapter.cta('button'));
      c.eq((await S.find('mraid.open')).length, 1, 'mraid.open without Liftoff');
    });
    await withSession(c, { id: 'liftoff', host: 'liftoff', hostOpts: { startViewable: false } }, async (S) => {
      await S.ev(() => { window.__done = false; window.__adapter.gate().then(() => { window.__done = true; }); });
      await settle(300);
      c.eq(await S.ev(() => window.__done), false, 'waits for viewableChange');
      await S.host(() => window.__host.viewable(true));
      await settle(80);
      c.eq(await S.ev(() => window.__done), true, 'starts on viewableChange(true)');
    });
  });

  await scenario('inmobi: mraid.open; FbPlayableAd.onCTAClick when MRAID is absent', async (c) => {
    await withSession(c, { id: 'inmobi', host: 'mraid3' }, async (S) => {
      await settle(200);
      await S.ev(() => window.__adapter.cta('button'));
      c.eq(await S.apis(), ['mraid.open'], 'mraid.open');
    });
    await withSession(c, { id: 'inmobi', host: 'meta', ad: { sdkWaitMs: 200 } }, async (S) => {
      await S.ev(() => window.__adapter.cta('button'));
      await settle(500);
      c.eq(await S.apis(), ['FbPlayableAd.onCTAClick'], 'FbPlayableAd.onCTAClick');
    });
  });

  await scenario('facebook / moloco: FbPlayableAd.onCTAClick() without parameters; no container -> window.open', async (c) => {
    for (const id of ['facebook', 'facebook_html', 'moloco']) {
      await withSession(c, { id, host: 'meta' }, async (S) => {
        await S.ev(() => window.__adapter.cta('button'));
        const r = await S.find('FbPlayableAd.onCTAClick');
        c.eq(r.length, 1, `${id}: onCTAClick called`);
        c.eq(r[0] && r[0].args, [0], `${id}: no parameters`);
      });
    }
  });

  await scenario('google: exitapi.js is a literal head script (served by the container) -> ExitApi.exit(); window.open is never touched', async (c) => {
    await withSession(c, { id: 'google', host: 'google' }, async (S) => {
      c.ok(S.log.requests.includes(DOC_GOOGLE_EXITAPI), 'exitapi.js requested at its documented URL');
      const headPart = S.html.slice(0, S.html.indexOf('</head>'));
      c.ok(headPart.includes(`<script type="text/javascript" src="${DOC_GOOGLE_EXITAPI}"></script>`), 'literal <script> tag inside <head>');
      c.ok(/<meta name="ad\.orientation" content="portrait,landscape">/.test(headPart), 'ad.orientation meta tag (auto = both)');
      await S.ev(() => window.__adapter.cta('button'));
      c.eq(await S.apis(), ['ExitApi.exit'], 'ExitApi.exit only');
      noErrors(c, S);
    });
    for (const [o, v] of [['portrait', 'portrait'], ['landscape', 'landscape']]) {
      const h = getNetwork('google').head({ orientation: o });
      c.ok(h.includes(`<meta name="ad.orientation" content="${v}">`), `ad.orientation = ${v}`);
    }
  });

  await scenario('tiktok: the SDK script precedes our code; openAppStore() on CTA; config.json orientation', async (c) => {
    await withSession(c, { id: 'tiktok', host: 'tiktok' }, async (S) => {
      c.ok(S.log.requests.includes(DOC_TIKTOK_SDK), 'playable-sdk.js requested at its documented URL');
      const i1 = S.html.indexOf(`<script src="${DOC_TIKTOK_SDK}"></script>`), i2 = S.html.indexOf('PL_ADS');
      c.ok(i1 > 0 && i1 < i2, 'SDK tag before the runtime script');
      c.ok(i1 > S.html.indexOf('<body>'), 'SDK tag inside <body> (documented: bottom of body, before the developer JS)');
      await S.ev(() => window.__adapter.cta('button'));
      c.eq(await S.apis(), ['openAppStore'], 'openAppStore only');
      noErrors(c, S);
    });
    const n = getNetwork('tiktok');
    c.eq(JSON.parse(n.extraFiles({ orientation: 'portrait' })['config.json']), { playable_orientation: 1 }, 'portrait -> 1');
    c.eq(JSON.parse(n.extraFiles({ orientation: 'landscape' })['config.json']), { playable_orientation: 2 }, 'landscape -> 2');
    c.eq(JSON.parse(n.extraFiles({ orientation: 'auto' })['config.json']), { playable_orientation: 0 }, 'auto -> 0');
  });
}

async function robustnessScenarios() {
  await scenario('robustness: hostile containers never make createAdapter / ready / cta throw', async (c) => {
    const ids = ['mraid', 'applovin', 'unity', 'ironsource', 'mintegral', 'vungle', 'liftoff', 'facebook', 'google', 'tiktok', 'moloco', 'inmobi', 'generic'];
    for (const id of ids) {
      await withSession(c, { id, host: 'none', create: false }, async (S) => {
        const r = await S.ev(() => {
          const thrower = () => { throw new Error('boom'); };
          window.mraid = { getState: thrower, getVersion: thrower, isViewable: thrower, addEventListener: thrower, open: thrower };
          window.dapi = { isReady: thrower, addEventListener: thrower, openStoreUrl: thrower };
          window.install = thrower; window.gameReady = thrower; window.gameEnd = thrower;
          window.FbPlayableAd = { onCTAClick: thrower }; window.ExitApi = { exit: thrower }; window.openAppStore = thrower; window.Liftoff = { open: thrower };
          window.ALPlayableAnalytics = { trackEvent: thrower };
          const out = [];
          try {
            const a = window.__create();
            a.ready(); a.start(); a.progress(0.5); a.end(true); a.endCard(true); a.retry(); a.interaction();
            out.push(a.cta('button'));
            a.destroy();
          } catch (e) { out.push('THROW ' + e.message); }
          return out;
        });
        c.ok(!String(r[0]).startsWith('THROW'), `${id}: ${r[0]}`);
      });
    }
  });

  await scenario('page visibility: hidden page = not viewable; pageshow restores', async (c) => {
    await withSession(c, { id: 'mintegral', host: 'mintegral' }, async (S) => {
      await S.ev(() => { window.__v = []; window.__adapter.onViewable((v) => window.__v.push(v)); });
      await S.ev(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
      c.eq(await S.ev(() => window.__adapter.isViewable()), false, 'hidden');
      await S.ev(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
      c.eq(await S.ev(() => [window.__adapter.isViewable(), window.__v]), [true, [false, true]], 'visible again');
    });
  });

  await scenario('destroy(): listeners and timers are released (a later host event changes nothing)', async (c) => {
    await withSession(c, { id: 'mraid', host: 'mraid3' }, async (S) => {
      await settle(200);
      const r = await S.ev(() => { window.__v = []; window.__adapter.onViewable((v) => window.__v.push(v)); window.__adapter.destroy(); return true; });
      await S.host(() => window.__host.viewable(false));
      c.eq(await S.ev(() => window.__v), [], 'no callback after destroy');
      c.ok(r, 'destroyed');
    });
  });

  await scenario('platform detection: UA picks the store, iPadOS (Mac UA + touch) counts as iOS, ad.platform overrides', async (c) => {
    await withSession(c, { id: 'generic', host: 'none', ua: UA.ios }, async (S) => { c.eq((await S.info()).platform, 'ios', 'iPhone UA'); });
    await withSession(c, { id: 'generic', host: 'none', ua: UA.android }, async (S) => { c.eq((await S.info()).platform, 'android', 'Android UA'); });
    await withSession(c, { id: 'generic', host: 'none', ad: { platform: 'ios' } }, async (S) => { c.eq([(await S.info()).platform, (await S.info()).storeUrl], ['ios', STORE.ios], 'override'); });
    const r = await (async () => {
      const S = await open({ id: 'generic', host: 'none' });
      try { return await S.ev(() => ({ ipad: PL_ADS.detectPlatform({ navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 } }), mac: PL_ADS.detectPlatform({ navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 } }) })); } finally { await S.close(); }
    })();
    c.eq(r, { ipad: 'ios', mac: 'other' }, 'iPadOS / Mac');
  });

  await scenario('variants: ids of profile variants and aliases resolve to the right strategy', async (c) => {
    const S = await open({ id: 'generic', host: 'none' });
    try {
      const m = await S.ev(() => ['mintegral_zip', 'facebook_html', 'Meta', 'pangle', 'levelplay', 'liftoff-monetize', 'nonsense', undefined, 'mraid3'].map((x) => PL_ADS.resolveAdapterId(x)));
      c.eq(m, ['mintegral', 'facebook', 'facebook', 'tiktok', 'ironsource', 'vungle', 'generic', 'generic', 'mraid'], 'resolveAdapterId');
      const meta = await S.ev(() => PL_ADS.ADAPTER_META);
      for (const id of NETWORK_IDS) {
        const n = getNetwork(id);
        const aid = await S.ev((x) => PL_ADS.resolveAdapterId(x), n.adapter);
        c.eq(meta[aid] && meta[aid].autoRedirect, n.rules.autoRedirect, `${id}: autoRedirect policy agrees between networks.js and ads.js`);
      }
    } finally { await S.close(); }
  });

  await scenario('no outgoing request except the SDK scripts of the profile (every profile)', async (c) => {
    for (const id of NETWORK_IDS) {
      await withSession(c, { id, host: 'none' }, async (S) => {
        await settle(120);
        await S.ev(() => { window.__adapter.cta('button'); });
        await settle(600);
        const allowed = new Set([AD_URL, HOST_URL, MRAID_URL, DOC_GOOGLE_EXITAPI, DOC_TIKTOK_SDK]);
        const extra = S.log.requests.filter((u) => !allowed.has(u));
        c.eq(extra, [], `${id}: unexpected requests`);
      });
    }
  });
}

/* ---------------------------------------------------------------------------------------------------------------------------------- main */

async function main() {
  await bundleAds();
  BROWSER = await launch();
  try {
    await ctaScenarios();
    await mraidScenarios();
    await appLovinScenarios();
    await ironSourceScenarios();
    await mintegralScenarios();
    await vungleScenarios();
    await livenessScenarios();
    await robustnessScenarios();
  } finally {
    await BROWSER.close();
  }
  const failed = results.filter((r) => r.fail.length);
  const checks = results.reduce((n, r) => n + r.n, 0);
  console.log(`\n${results.length - failed.length}/${results.length} scenarios passed (${checks} checks)`);
  if (VERBOSE) for (const r of results) console.log(`${r.fail.length ? 'FAIL' : 'ok'} ${r.name}`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
