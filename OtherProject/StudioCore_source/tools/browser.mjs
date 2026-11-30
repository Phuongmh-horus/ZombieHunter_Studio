// Shared helper: launch headless Chromium with software WebGL2 (SwiftShader).
import fs from 'node:fs';
import { chromium } from 'playwright-core';
// Which Chromium runs the tests: CHROME_PATH (full path of chrome / chromium / msedge) wins; else the sandbox build if present;
// else CHROME_CHANNEL ('chrome' | 'msedge', the installed browser); else Playwright's own download (`npx playwright-core install chromium`).
const SANDBOX = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
export const CHROME = process.env.CHROME_PATH || (fs.existsSync(SANDBOX) ? SANDBOX : undefined);
export async function launch(extraArgs = []) {
  return chromium.launch({
    ...(CHROME ? { executablePath: CHROME } : process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {}),
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
           '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required',
           '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run', '--disable-default-apps', ...extraArgs],
  });
}
export async function newPage(browser, w = 1280, h = 720, opts = {}) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, ...opts });
  page.on('console', m => { const t = m.type(); if (t === 'error' || t === 'warning' || process.env.VERBOSE) console.log(`[console.${t}]`, m.text()); });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  return page;
}
