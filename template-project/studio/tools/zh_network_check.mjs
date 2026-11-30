// Real Zombie Hunter exports x the Core's network SDK MOCKS (pipeline/export/mocks.mjs): boot from file://, console clean, no request but the
// profile's own SDK tags, a play with a bot, then the CTA must call the network's store API once with the one Zombie War link.
//   node tools/zh_network_check.mjs <exports dir (release/exports)> [--stage 2]
// MOCKS ONLY: passing here is not acceptance by a network.
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';
import { launch, listNetworks, getNetwork, resolveAdapterId, mockFor, openPlayable, waitStatus, calls, tempDir } from '../pipeline/export/harness.mjs';

const dir = path.resolve(process.argv[2] || '../../release/exports');
const stage = (() => { const i = process.argv.indexOf('--stage'); return i > 0 ? process.argv[i + 1] : '2'; })();
const STORE = 'https://play.google.com/store/apps/details?id=com.horus.zombie.war';
const STORE_APIS = ['window.open', 'mraid.open', 'dapi.openStoreUrl', 'install', 'message', 'FbPlayableAd.onCTAClick', 'ExitApi.exit', 'openAppStore', 'Liftoff.open'];   // the store call of each adapter (mocks record these names)
const browser = await launch();
const rows = [];
for (const net of listNetworks()) {
  const folder = path.join(dir, net.id);
  if (!fs.existsSync(folder)) { rows.push({ net: net.id, ok: false, why: 'no export folder' }); continue; }
  const sdir = path.join(folder, `stage_${stage}`);
  const file0 = fs.existsSync(sdir) && fs.readdirSync(sdir).find((f) => /\.(html|zip)$/.test(f));
  if (!file0) { rows.push({ net: net.id, ok: false, why: 'no export of the stage' }); continue; }
  let html = path.join(sdir, file0);
  if (file0.endsWith('.zip')) {
    const t = tempDir(`zhnet_${net.id}`), z = unzipSync(fs.readFileSync(html));
    for (const [n, b] of Object.entries(z)) { const p = path.join(t, n); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, b); }
    const main = Object.keys(z).find((n) => /(^|\/)index\.html$/.test(n)) || Object.keys(z).find((n) => n.endsWith('.html'));
    html = path.join(t, main);
  }
  const mock = mockFor(getNetwork(net.id).adapter || resolveAdapterId(net.id));
  const allow = (getNetwork(net.id).externalAllow || []).map((x) => new RegExp(x));
  const P = await openPlayable(browser, html, { mock, platform: 'android', viewport: { width: 412, height: 915 } });
  const r = { net: net.id, bytes: fs.statSync(path.join(sdir, file0)).size };
  try {
    const st = await waitStatus(P.target, 60000);
    r.ready = st.ok; r.readyMs = st.ms;
    if (st.ok) {
      await P.target.evaluate(() => { const g = window.__playable.game; g.begin(); g.setBot({ skill: 1 }); });
      await P.page.waitForTimeout(2500);
      const before = (await calls(P.page, P.target)).length;
      await P.target.evaluate(() => window.__playable.cta('button'));
      await P.page.waitForTimeout(500);
      const after = (await calls(P.page, P.target)).slice(before);
      r.ctaCalls = after.map((c) => c.api);
      r.storeCalls = after.filter((c) => STORE_APIS.includes(c.api)).length;
      r.ctaUrl = after.filter((c) => STORE_APIS.includes(c.api)).map((c) => c.url || (c.args && c.args[0])).find(Boolean) || null;
    }
    r.errors = P.log.errors.concat(P.log.console.filter((l) => l.startsWith('[error]')));
    r.external = P.log.external.filter((u) => !allow.some((re) => re.test(u)));
    r.ok = !!(r.ready && r.storeCalls === 1 && (!r.ctaUrl || r.ctaUrl === STORE || r.ctaUrl === 'download') && !r.errors.length && !r.external.length);
  } catch (e) { r.ok = false; r.why = e.message; } finally { await P.close(); }
  rows.push(r);
  console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${net.id.padEnd(14)} ${(r.bytes / 1e6).toFixed(2)} MB ready ${r.ready ? r.readyMs + ' ms' : 'no'} cta ${JSON.stringify(r.ctaCalls || [])} url ${r.ctaUrl === STORE ? 'zombie.war' : r.ctaUrl} errors ${(r.errors || []).length} external ${(r.external || []).length}${r.why ? ' ' + r.why : ''}`);
}
await browser.close();
fs.writeFileSync(path.join(dir, 'NETWORK_MOCK_CHECK.json'), JSON.stringify({ note: 'Core SDK mocks only; not acceptance by any network', stage, rows }, null, 1));
console.log(`network mock check: ${rows.filter((r) => r.ok).length}/${rows.length} ok`);
process.exitCode = rows.every((r) => r.ok) ? 0 : 1;
