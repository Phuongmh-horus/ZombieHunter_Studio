// Browser harness for the editor.
//   import { openStudio } from './studio_test.mjs';
//   const s = await openStudio({ file: 'dist/dev.html', w: 1440, h: 810 });      // waits for window.__studio.ready
//   await s.shot('scratch/x.png');   s.errors  (console errors + page errors)   await s.close();
// CLI:  node tools/studio_test.mjs smoke [file] [outPrefix]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './browser.mjs';

// role: the suites start as 'dev' so they see every control (docs/LAYOUT.md section 3); a test passes role: 'ua' | 've' to check another role (uimode: 'basic' = 'ua')
export async function openStudio({ file = 'dist/TemplateProject.html', w = 1440, h = 810, query = '', lang, level, timeout = 60000, browser: shared, init, dpr = 1, uimode = 'expert', role } = {}) {
  const browser = shared || await launch();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  const errors = [], logs = [];
  page.on('console', (m) => { const t = m.type(); const txt = m.text(); logs.push(`[${t}] ${txt}`); if (t === 'error') errors.push(txt); if (process.env.VERBOSE) console.log(`[console.${t}]`, txt); });
  page.on('pageerror', (e) => { errors.push('PAGEERROR ' + (e.stack || e.message)); console.log('[pageerror]', e.stack || e.message); });
  if (lang) await page.addInitScript((l) => { try { localStorage.setItem('zombie_hunter.ui.v1', JSON.stringify({ lang: l })); } catch (e) { /* ignore */ } }, lang);
  await page.addInitScript(([m, r]) => { try { localStorage.setItem('zombie_hunter.uimode.v1', m); localStorage.setItem('zombie_hunter.role.v1', r); } catch (e) { /* ignore */ } }, [uimode, role || (uimode === 'basic' ? 'ua' : 'dev')]);
  if (init) await page.addInitScript(init);
  const url = (/^https?:/.test(file) ? file : pathToFileURL(path.resolve(file)).href) + (query ? '?' + query : '');
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__studio && window.__studio.ready, null, { timeout }).catch(async (e) => {
    const msg = await page.evaluate(() => document.querySelector('.splash-step')?.textContent || '').catch(() => '');
    throw new Error(`studio did not become ready in ${timeout} ms (${msg}) errors=${JSON.stringify(errors.slice(0, 5))}`);
  });
  if (level) await page.evaluate((id) => window.__studio.openTemplate(id), level);
  const s = {
    browser, ctx, page, errors, logs, bootMs: Date.now() - t0,
    ev: (fn, arg) => page.evaluate(fn, arg),
    settle: async (ms = 350) => { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.waitForTimeout(ms); },
    shot: async (p, opts = {}) => { fs.mkdirSync(path.dirname(path.resolve(p)), { recursive: true }); await page.screenshot({ path: p, ...opts }); return p; },
    close: async () => { await ctx.close(); if (!shared) await browser.close(); },
  };
  return s;
}

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  const [cmd = 'smoke', file = 'dist/dev.html', prefix = 'scratch/studio_smoke'] = process.argv.slice(2);
  if (cmd === 'smoke') {
    const s = await openStudio({ file });
    console.log('boot', s.bootMs, 'ms');
    await s.settle(600);
    await s.shot(`${prefix}.png`);
    const info = await s.ev(() => { const e = window.__studio; return { level: e.levelName, frame: e.frame, ppu: e.view.ppu, panels: e.registry.list('panels').map((p) => p.id) }; });
    console.log(JSON.stringify(info));
    console.log('errors:', s.errors.length); for (const e of s.errors.slice(0, 20)) console.log('  ', e.slice(0, 400));
    await s.close();
    process.exit(s.errors.length ? 1 : 0);
  }
}
