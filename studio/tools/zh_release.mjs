// Delivery folder <repo>/release: the studio (one HTML, file://), every scenario exported for the 15 network profiles, a size table and a preview page.
//   node tools/zh_release.mjs            (about a minute)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { listNetworks } from '../src/export/networks.js';

const STUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(STUDIO, '../release');   // repo root release/ (studio/ sits at the root since 2026-12-02)
const SHIPPED = 3;   // stages 1..3 ship: 1 = PLA original, 2 = the KICHBAN sample, 3 = KICHBAN 2 (other maps: Publish > Export > batch, many maps x many networks in one click)
const STORE = 'https://play.google.com/store/apps/details?id=com.horus.zombie.war';
const run = (args) => execFileSync(process.execPath, args, { cwd: STUDIO, stdio: ['ignore', 'pipe', 'inherit'] }).toString();

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
run(['pipeline/pack/studio-pack.mjs']);
run(['build/build.mjs', '--quiet', '--out', path.join(OUT, 'ZombieHunter.html')]);
// one folder per network and scenario: several profiles use a fixed file name (index.html), so --all would overwrite scenarios
const nets = listNetworks().map((n) => n.id);
const levelFiles = fs.readdirSync(path.join(STUDIO, 'data/levels')).filter((f) => /^\d+\.json$/.test(f) && parseInt(f) <= SHIPPED).sort((a, b) => parseInt(a) - parseInt(b));
const size = {}, logs = [];
for (const net of nets) for (const f of levelFiles) {
  const n = parseInt(f), dir = path.join(OUT, 'exports', net, `stage_${n}`);
  const ex = spawnSync(process.execPath, ['build/export-cli.mjs', '--level', `data/levels/${f}`, '--network', net, '--out', dir + '/', '--name', `zombie_hunter_s${n}`, '--store', STORE, '--android', STORE, '--ios', STORE, '--encoding', 'b85', '--quiet'], { cwd: STUDIO, encoding: 'utf8' });
  const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  const main = files.find((x) => /\.(html|zip)$/.test(x));
  size[`${net}|${n}`] = main ? { bytes: fs.statSync(path.join(dir, main)).size, ok: ex.status === 0, file: path.relative(OUT, path.join(dir, main)) } : { bytes: 0, ok: false };
  logs.push(`== ${net} stage ${n} (exit ${ex.status})\n${ex.stdout}${ex.stderr}`);
}
fs.writeFileSync(path.join(OUT, 'exports', 'export-log.txt'), logs.join('\n'));
const limits = Object.fromEntries(listNetworks().map((x) => [x.id, x.maxBytes]));
const head = `| network | limit | ${levelFiles.map((f) => `S${parseInt(f)}`).join(' | ')} |\n|---|---:|${levelFiles.map(() => '---:').join('|')}|`;
const body = nets.map((net) => `| ${net} | ${(limits[net] / 1e6).toFixed(2)} MB | ${levelFiles.map((f) => { const x = size[`${net}|${parseInt(f)}`]; return x.bytes ? `${(x.bytes / 1e6).toFixed(2)}${x.ok ? '' : ' !'}` : '—'; }).join(' | ')} |`).join('\n');
fs.writeFileSync(path.join(OUT, 'exports', 'SIZES.md'), `# Dung lượng bản xuất (MB = 10^6 byte)\n\nS1 = bản gốc PLA, S2 = kịch bản KICHBAN (carbine → minigun, tên lửa) trên Map 1; các map khác xuất bằng Publish › Xuất file › Xuất hàng loạt. "!" = bản xuất có lỗi (vượt giới hạn). Mỗi thư mục exports/<mạng>/stage_<n>/ là file để tải lên mạng đó.\n\n${head}\n${body}\n`);
const levels = fs.readdirSync(path.join(STUDIO, 'data/levels')).filter((f) => /^\d+\.json$/.test(f) && parseInt(f) <= SHIPPED).sort((a, b) => parseInt(a) - parseInt(b))
  .map((f) => { const j = JSON.parse(fs.readFileSync(path.join(STUDIO, 'data/levels', f), 'utf8')); return { n: parseInt(f), name: j.DraftName || j.name }; });
const kb = (p) => (fs.existsSync(p) ? `${(fs.statSync(p).size / 1e6).toFixed(2)} MB` : 'không có');
const cards = levels.map((l) => {
  const rel = `exports/generic/stage_${l.n}/zombie_hunter_s${l.n}.html`;
  return `<figure><iframe src="${rel}" title="${l.name}" loading="lazy"></iframe><figcaption><b>${l.name}</b><br><a href="${rel}">Mở toàn màn hình</a> · ${kb(path.join(OUT, rel))}</figcaption></figure>`;
}).join('\n');
const sizes = fs.existsSync(path.join(OUT, 'exports', 'SIZES.md')) ? fs.readFileSync(path.join(OUT, 'exports', 'SIZES.md'), 'utf8') : '';
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
fs.writeFileSync(path.join(OUT, 'index.html'), `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Zombie Hunter — bản xem trước</title>
<style>body{margin:0;background:#0d0f14;color:#e8e2d6;font:15px/1.5 system-ui,sans-serif}header{padding:20px 24px;border-bottom:1px solid #2a2f3a}a{color:#ffb200}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:20px;padding:24px}figure{margin:0}iframe{width:100%;aspect-ratio:412/915;border:2px solid #2a2f3a;border-radius:18px;background:#000}
pre{white-space:pre-wrap;padding:0 24px 24px;color:#9aa3b2;font-size:12px}</style></head><body>
<header><h1 style="margin:0 0 6px">Zombie Hunter — Playable Ads Studio</h1>
<p style="margin:0"><a href="ZombieHunter.html"><b>Mở studio</b></a> (một file, chạy offline trong Chrome) · Bản xuất cho 15 mạng: thư mục <code>exports/</code> · Bảng dung lượng bên dưới.
Mỗi khung bên dưới là bản xuất <b>generic</b> thật của một kịch bản; bấm vào khung để chơi.</p></header>
<main>${cards}</main><pre>${esc(sizes)}</pre></body></html>\n`);
console.log(`release: ${OUT}\n  studio ${kb(path.join(OUT, 'ZombieHunter.html'))}, ${levels.length} scenarios, preview index.html`);
