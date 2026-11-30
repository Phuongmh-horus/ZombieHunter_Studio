// Export all: every network profile for one level -> ONE zip (<network>/<file>) + sizes.csv + sizes.md + README.txt. Browser + Node (no node APIs); the UI and the CLI use it.
import { exportPlayable, ExportError } from './exporter.js';
import { listNetworks, getNetwork } from './networks.js';
import { buildZip } from './pack.js';
import { sizeParts, sizeTableCsv, sizeTableMarkdown, formatBytes } from './report.js';

const te = new TextEncoder();
const tick = () => new Promise((r) => setTimeout(r, 0));

/** one network -> a table row (never throws: an ExportError becomes `error`) */
export async function exportOne({ level, settings, ad, network, bank, runtimeJs, trackingJs, options = {} }) {
  const row = { network, file: '', measured: 0, limit: 0, basis: 'file', ok: false, errors: 0, warnings: 0, parts: [], report: null, bytes: null };
  try {
    const res = await exportPlayable({ level, settings, ad, network, bank, runtimeJs, trackingJs, options: { throwOnError: false, ...options } });
    const r = res.report;
    Object.assign(row, { file: res.main, measured: r.measuredBytes ?? r.totalBytes ?? 0, limit: r.limitBytes || 0, basis: (r.network && r.network.limitBasis) || 'file', ok: !!r.ok,
      errors: (r.errors || []).length, warnings: (r.warnings || []).length, parts: sizeParts(r), report: r, bytes: res.files[res.main] || null, main: res.main, mime: res.mime, html: res.html });
  } catch (e) {
    row.error = e instanceof ExportError ? e.message : String(e && e.message || e);
    row.errors = 1;
  }
  return row;
}

/**
 * @param a { level, settings, ad, bank, runtimeJs, networks?: string[] (default: all 15), options?, onProgress?(i, n, id), name? }
 * @returns {{ rows, zip: Uint8Array, files: Object<string,Uint8Array>, csv: string, md: string }}  files that failed are listed in the table but not zipped
 */
export async function exportAll({ level, settings, ad, bank, runtimeJs, trackingJs, networks, options = {}, onProgress, name = 'playable', cancelled } = {}) {
  const ids = (networks && networks.length ? networks : listNetworks().map((n) => n.id));
  const rows = [], files = {};
  for (let i = 0; i < ids.length; i++) {
    if (cancelled && cancelled()) break;
    const id = ids[i];
    if (onProgress) onProgress(i, ids.length, id);
    await tick();
    const row = await exportOne({ level, settings, ad, network: id, bank, runtimeJs, trackingJs, options: { ...options, name: `${name}_${id}`.replace(/[^A-Za-z0-9._-]+/g, '_') } });
    if (row.bytes && row.ok !== false) files[`${id}/${row.file}`] = row.bytes;
    else if (row.bytes) files[`${id}/FAILED_${row.file}`] = row.bytes;           // kept for inspection: the table says it is over a limit / has errors
    rows.push(row);
  }
  if (onProgress) onProgress(ids.length, ids.length, '');
  const when = new Date().toISOString().slice(0, 10);
  const md = sizeTableMarkdown(rows, { title: `# Size table - ${name} (${when})`, note: 'Sizes are decimal (1 MB = 1,000,000 bytes) on each network\'s own basis (file | zip | unzipped). "FAIL" = the exporter reported errors (for example over the size limit): the file is in the zip as FAILED_<name>. Verified against mocks only: real network acceptance is manual (docs/PUBLISH.md).' });
  const csv = sizeTableCsv(rows);
  const readme = [
    `Zombie Hunter - export of ${name} for ${rows.length} network profiles (${when}).`,
    '', ...rows.map((r) => `${r.network.padEnd(14)} ${r.error ? 'ERROR ' + r.error : `${r.ok ? 'ok  ' : 'FAIL'} ${r.file}  ${formatBytes(r.measured)}${r.limit ? ' / ' + formatBytes(r.limit) : ''} (${r.basis})`}`),
    '', 'Each folder holds the file to upload to that network. Only mock adapters were tested: use the network\'s own preview tool before a campaign (see docs/PUBLISH.md, section "Preview tools").',
  ].join('\n') + '\n';
  const all = { ...files, 'sizes.csv': te.encode(csv), 'sizes.md': te.encode(md), 'README.txt': te.encode(readme) };
  const zip = buildZip(all, { level: 6 });
  return { rows, zip, files: all, csv, md };
}
export { getNetwork };
