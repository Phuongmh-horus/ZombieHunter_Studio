// test_all: timeout=180 browser
import assert from 'node:assert/strict';
import { openStudio } from '../studio_test.mjs';
const s = await openStudio({ file: process.argv[2] || 'dist/dev.html', w: 1366, h: 768, lang: 'vi', level: '2' });
const { page, ev } = s;
const click = (sel) => page.locator(sel).first().evaluate(el => el.click());
const cmd = (id) => ev((id) => __studio.run(id), id);
const expectText = async (sel, str) => {
  await page.waitForFunction(([sel, str]) => [...document.querySelectorAll(sel)].some(el => el.innerText?.includes(str)), [sel,str]);
};
try {
  for (const [lang, nurse, scene, random, fps] of [
    ['VI', 'Y tá', 'Tự cập nhật', 'Ngẫu nhiên', 'FPS mục tiêu'],
    ['EN', 'Nurse', 'Auto Update', 'Random', 'Target FPS'],
    ['VI', 'Y tá', 'Tự cập nhật', 'Ngẫu nhiên', 'FPS mục tiêu'],
  ]) {
    await page.locator('.topbar-lang').getByRole('button', { name: lang }).evaluate(el => el.click());
    await cmd('scenario.open');
    await click('[data-embedded-tab="scenario.pace"]');
    await expectText('[data-sc="group"] option[value="bot_zombie_nor_nurse"]', nurse);
    await cmd('scene.mode.3d');
    await expectText('[data-sc="auto-update"]', scene);
    await expectText('.sc-h-t', lang === 'VI' ? 'Camera người chơi' : 'Player camera');
    await cmd('autotest.open');
    await expectText('[data-at="profiles"]', random);
    await cmd('recorder.open');
    await expectText('[data-rc=panel]', fps);
    const leaks = await ev(() => [...document.querySelectorAll('button, option, [role=tab], .lbl')]
      .filter(el => el.getClientRects().length && /^(scn|sc|pt|pf|at|rc|ue|pub|opt|ml|al|layout|role)\.[\w.-]+$/.test(el.textContent.trim()))
      .map(el => el.textContent));
    assert.deepEqual(leaks, []);
    console.log('PASS', lang, 'Scenario, Scene, Auto Test and Recorder');
  }
} finally {
  await s.close();
}
