// "Mở màn" modal: shipped stages (ids from data/levels/*.json), saved projects and file entry points. Stage thumbnails: GameAdapter.thumbnail (optional, later).
import { useEffect, useRef, useState } from 'preact/hooks';
import { editor } from '../core/editor.js';
import { getRole } from '../core/role.js';
import { canAuthor } from '../core/roles.mjs';
import { t } from '../core/i18n.js';
import { Icon } from '../ui/icons.jsx';
import { Tabs, cx, Spinner, TextField, Button } from '../ui/kit.jsx';
import { openModal, confirmDialog, showMenu } from '../ui/overlay.jsx';
import { listProjects, loadProject, deleteProject, renameProject, duplicateProject, openFile, pickFile, saveCurrent } from '../core/persist.js';

const thumbCache = new Map();
const searchText = (value) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
/** stage thumbnail drawn lazily (IntersectionObserver) by GameAdapter.thumbnail -> src/shared/level/thumb.mjs drawStageThumb */
function Thumb({ id }) {
  const host = useRef(null);
  useEffect(() => {
    let dead = false;
    const draw = async () => {
      let cv = thumbCache.get(id);
      if (!cv && editor.adapter.thumbnail) { try { cv = editor.adapter.thumbnail(await editor.assets.templateJson(id), 240, 320); } catch (e) { console.warn('thumbnail failed', id, e); } if (cv) thumbCache.set(id, cv); }
      if (dead || !host.current || !cv) return;
      const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0); c.style.cssText = 'width:100%;height:100%;object-fit:contain'; host.current.replaceChildren(c);
    };
    const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); draw(); } }, { rootMargin: '160px' }) : null;
    if (io && host.current) io.observe(host.current); else draw();
    return () => { dead = true; io && io.disconnect(); };
  }, [id]);
  return <div class="lb-thumb" ref={host}><Spinner /></div>;
}

function Body({ close }) {
  const [tab, setTab] = useState('templates');
  const [projects, setProjects] = useState(null);
  const [names, setNames] = useState({});
  const [q, setQ] = useState('');
  const refresh = () => listProjects().then(setProjects);
  const templates = editor.assets.templates();
  useEffect(() => {
    let live = true;
    refresh();
    if (editor.adapter.levelName) {
      Promise.all(templates.map(async ({ id }) => {
        try { return [id, editor.adapter.levelName(await editor.assets.templateJson(id))]; }
        catch { return [id, '']; }
      })).then((entries) => { if (live) setNames(Object.fromEntries(entries)); });
    }
    return () => { live = false; };
  }, []);
  const nameOf = (id) => names[id] || t('lv.stageN', { n: id });
  const query = searchText(q.trim()), matches = (name) => searchText(name).includes(query);
  const tpl = templates.filter(({ id }) => matches(id) || matches(nameOf(id)));
  const saved = projects?.filter(({ name }) => matches(name));
  const cur = editor.project.source;
  const openTpl = async (id) => {
    if (editor.dirty) await saveCurrent();
    await editor.openTemplate(id);
    close(true);
    editor.toast(t('proj.opened', { name: editor.levelName }), { kind: 'success' });
  };
  const openProj = async (id) => {
    if (editor.dirty) await saveCurrent();
    if (await loadProject(id)) close(true);
  };
  const delProj = async (p) => { if (await confirmDialog({ title: t('lv.delete'), message: t('lv.deleteAsk', { name: p.name }), danger: true, confirm: t('common.delete') })) { await deleteProject(p.id); refresh(); } };
  const renameProj = async (p) => { const n = await askText(t('lv.rename'), p.name); if (n && n !== p.name) { await renameProject(p.id, n); refresh(); } };
  const dupProj = async (p) => { if (await duplicateProject(p.id, t('lv.copyName', { name: p.name }))) refresh(); };
  const projMenu = (e, p) => { e.stopPropagation(); showMenu(e.currentTarget, [
    { label: t('lv.open'), icon: 'folder', onClick: () => openProj(p.id) },
    { label: t('lv.rename'), onClick: () => renameProj(p) },
    { label: t('lv.duplicate'), icon: 'copy', onClick: () => dupProj(p) },
    { divider: true },
    { label: t('lv.delete'), icon: 'trash', danger: true, onClick: () => delProj(p) },
  ], { align: 'right' }); };
  const fromFile = async () => {
    const f = await pickFile(); if (!f) return;
    try { await openFile(f); close(true); editor.toast(t('proj.opened', { name: f.name }), { kind: 'success' }); } catch (e) { editor.toast(t('proj.openFail', { msg: e.message }), { kind: 'error' }); }
  };
  return (
    <div class="lb">
      <div class="lb-actions">
        {canAuthor(getRole()) && typeof editor.adapter?.newLevel === 'function' && <button type="button" class="lb-act accent" onClick={() => { close(true); editor.run('generate.open'); }} data-lb="new">
          <Icon name="wand" size={26} /><div><b>{t('top.newLevel')}</b><span>{t('lv.generateSub')}</span></div>
        </button>}
        <button type="button" class="lb-act" onClick={fromFile}>
          <Icon name="upload" size={26} /><div><b>{t('lv.fromFile')}</b><span>{t('lv.fromFileSub')}</span></div>
        </button>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'templates', label: t('lv.templates') }, { id: 'projects', label: t('lv.projects'), badge: projects?.length ? <span class="badge">{projects.length}</span> : null }]} />
      <div class="row gap-8" style="padding:8px 2px"><input class="input" data-testid="lb-search" aria-label={t('lv.search')} placeholder={t('lv.search')} value={q} onInput={(e) => setQ(e.currentTarget.value)} style="flex:1" />{tab === 'templates' && <span class="muted">{t('lv.count', { n: tpl.length })}</span>}</div>
      {tab === 'templates' && (
        <div>
          {!tpl.length ? <div class="empty"><Icon name="folder" size={34} stroke={1.4} /><div>{t(query ? 'lv.noMatches' : 'lv.emptyList')}</div></div> : (
            <div class="lb-grid stages">
              {tpl.map((l) => (
                <button type="button" class={cx('lb-card card hover', cur === l.id && 'cur')} key={l.id} data-stage={l.id} onClick={() => openTpl(l.id)}>
                  <Thumb id={l.id} />
                  <div class="lb-meta">
                    <div class="row"><b class="grow ellipsis" title={nameOf(l.id)}>{nameOf(l.id)}</b>{cur === l.id && <span class="chip on">{t('lv.current')}</span>}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {tab === 'projects' && (
        projects == null ? <div class="center" style="padding:40px"><Spinner size={22} /></div>
          : !saved.length ? <div class="empty"><Icon name="folder" size={34} stroke={1.4} /><div>{t(projects.length ? 'lv.noMatches' : 'lv.noProjects')}</div></div>
            : <div class="lb-grid">{saved.map((p) => (
              <div class="lb-card card hover" key={p.id} onClick={() => openProj(p.id)} role="button" tabIndex={0} onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openProj(p.id); }
              }}>
                <div class="lb-meta">
                  <div class="row"><b class="grow ellipsis">{p.name}</b><button type="button" class="iconbtn sm" data-tip={t('lv.more')} data-lb="proj-more" onClick={(e) => projMenu(e, p)}><Icon name="dots" size={14} /></button><button type="button" class="iconbtn sm danger" data-tip={t('lv.delete')} onClick={(e) => { e.stopPropagation(); delProj(p); }}><Icon name="trash" size={14} /></button></div>
                  <div class="hint">{t('lv.savedAt', { t: new Date(p.savedAt).toLocaleString() })}</div>
                </div>
              </div>))}</div>
      )}
    </div>
  );
}
let browserImpl = null;
/** a module (workspace, feature 017) may replace the browser by a richer one: setLevelBrowserImpl(() => modalPromise) */
export function setLevelBrowserImpl(fn) { browserImpl = fn; }
export const openLevelBrowser = () => (browserImpl ? browserImpl() : openModal(Body, {}, { title: t('lv.title'), subtitle: t('lv.sub'), size: 'lg' }));

/** a one-field text dialog -> the trimmed text, or null */
function askText(title, value) {
  const Body = ({ close }) => {
    const [v, setV] = useState(value);
    return (
      <div style="padding:16px 18px;display:flex;flex-direction:column;gap:12px">
        <TextField value={v} onChange={setV} commit="input" autoFocus onEnter={(x) => close(String(x).trim() || null)} />
        <div class="row" style="justify-content:flex-end;gap:8px"><Button onClick={() => close(null)}>{t('common.cancel')}</Button><Button variant="primary" onClick={() => close(v.trim() || null)}>{t('common.ok')}</Button></div>
      </div>
    );
  };
  return openModal(Body, {}, { title, size: 'sm' });
}
