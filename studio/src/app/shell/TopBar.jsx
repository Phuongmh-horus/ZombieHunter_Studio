import { useEffect, useState } from 'preact/hooks';
import { editor } from '../core/editor.js';
import { registry } from '../core/registry.js';
import { t, getLang, setLang } from '../core/i18n.js';
import { useTopic } from '../core/hooks.js';
import { saveCurrent, downloadProject, downloadLevelJson, pickFile, openFile } from '../core/persist.js';
import { Icon } from '../ui/icons.jsx';
import { Button, IconButton, TextField, cx } from '../ui/kit.jsx';
import { showMenu, confirmDialog } from '../ui/overlay.jsx';
import { openLevelBrowser } from './LevelBrowser.jsx';
import { openShortcuts } from './Help.jsx';
import { openPalette } from './CommandPalette.jsx';
import { Safe } from './Safe.jsx';
import { WindowButton } from './layout/menus.jsx';
import { shownInMode } from '../core/uimode.js';
import { RoleSwitch } from './RoleSwitch.jsx';
import { slotItems } from './Slot.jsx';
import { getRole } from '../core/role.js';
import { canAuthor } from '../core/roles.mjs';
import studioConfig from '../../../studio.config.json';
const BRAND = (() => { const w = String(studioConfig.name || '').toUpperCase().split(/\s+/); return [w[0] || '', w.slice(1).join(' ')]; })();   // display name of the product (studio.config.json)

function Logo() {
  return (
    <div class="logo" data-tip={t('app.subtitle')}>
      <svg width="26" height="26" viewBox="0 0 32 32"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#46e6ff" /><stop offset="1" stop-color="#9a6bff" /></linearGradient></defs>
        <path d="M16 2.5l11.3 6.5v14L16 29.5 4.7 23V9z" fill="none" stroke="url(#lg)" stroke-width="2.2" stroke-linejoin="round" />
        <path d="M11 11.5h6.2a4.5 4.5 0 010 9H11z" fill="url(#lg)" opacity=".9" /><circle cx="22.5" cy="16" r="1.6" fill="#fff" /></svg>
      <div class="lt"><b class="display">{BRAND[0]}</b><i>{BRAND[1]}</i></div>
    </div>
  );
}

function HistoryMenu() {
  useTopic('history');
  const open = (e) => {
    const list = editor.history.undoStack.slice(-18).reverse();
    const items = list.length ? list.map((en, i) => ({ label: en.label || en.kind, icon: i === 0 ? 'history' : undefined, onClick: () => { for (let k = 0; k <= i; k++) editor.undo(); } })) : [{ label: t('hist.empty'), disabled: true }];
    showMenu(e.currentTarget, [{ header: t('hist.title') }, ...items], { minWidth: 240 });
  };
  return <IconButton icon="history" size="sm" tip={t('top.history')} onClick={open} disabled={!editor.history.canUndo} />;
}

export function TopBar() {
  useTopic('history', 'project', 'level', 'registry', 'uimode');
  const L = editor.level, author = canAuthor(getRole());
  const lang = getLang();
  const [, tick] = useState(0);
  useEffect(() => { const h = setInterval(() => tick((x) => x + 1), 20000); return () => clearInterval(h); }, []);
  // a module (workspace) may provide the whole project menu: editor.provide('workspace.projectMenu', (anchorElement) => ...)
  const projectMenu = (e) => { const svc = editor.service('workspace.projectMenu'); return svc ? svc(e.currentTarget) : builtinProjectMenu(e); };
  const builtinProjectMenu = (e) => showMenu(e.currentTarget, [
    { label: t('proj.save'), icon: 'save', shortcut: 'Ctrl+S', onClick: async () => { await saveCurrent(); editor.toast(t('proj.saved'), { kind: 'success' }); } },
    ...slotItems('project.menu', { anchor: e.currentTarget }).map((item) => item.menu(e.currentTarget)),
    { label: t('proj.open'), icon: 'upload', onClick: async () => { const f = await pickFile(); if (!f) return; try { await openFile(f); editor.toast(t('proj.opened', { name: f.name }), { kind: 'success' }); } catch (err) { editor.toast(t('proj.openFail', { msg: err.message }), { kind: 'error' }); } } },
    { divider: true },
    { label: t('proj.download'), icon: 'download', onClick: downloadProject },
    ...(author ? [{ label: t('proj.downloadLevel'), icon: 'download', onClick: downloadLevelJson }] : []),
    { divider: true },
    ...(author ? [{ label: t('proj.revert'), icon: 'restart', disabled: !/^\d+$/.test(editor.project.source || ''), onClick: async () => { if (await confirmDialog({ title: t('proj.revert'), message: t('proj.revertAsk'), danger: true })) editor.openTemplate(editor.project.source); } }] : []),
    { divider: true },
    { label: t('proj.shortcuts'), icon: 'keyboard', onClick: openShortcuts },
  ]);
  const left = registry.list('topbar', (x) => x.align === 'left' && shownInMode(x));
  const right = registry.list('topbar', (x) => x.align !== 'left' && shownInMode(x));
  return (
    <header class="topbar" data-tour="topbar">
      <Logo />
      <div class="divider v" />
      <Button size="sm" icon="folder" onClick={openLevelBrowser} tip={t('top.openLevel')} aria-label={t('top.openLevel')} class="topbar-open" kbd="ctrl+o"><span class="topbar-label">{t('top.openLevel')}</span></Button>
      {author && typeof editor.adapter?.newLevel === 'function' && <Button size="sm" variant="ghost" icon="wand" onClick={() => editor.run('generate.open')} data-lb="new" tip={t('top.newLevel')} aria-label={t('top.newLevel')}><span class="topbar-label">{t('top.newLevel')}</span></Button>}
      <IconButton icon="chevDown" size="sm" tip={t('top.project')} onClick={projectMenu} />
      <div class="divider v" />
      <div class="lvname" data-tip={editor.levelName || t('top.levelName')}>
        <span class={cx('dot', editor.project.dirty && 'dirty')} data-tip={editor.project.dirty ? t('top.unsaved') : t('top.saved')} />
        {L && (author ? <TextField aria-label={t('top.levelName')} value={editor.levelName} onChange={(v) => editor.patch('level', 'DraftName', v.trim() || editor.levelName, { label: t('top.levelName') })} /> : <span class="ellipsis">{editor.levelName}</span>)}
      </div>
      {left.map((it) => <Safe key={it.id} id={it.id} inline><it.component /></Safe>)}
      <div class="grow" />
      <IconButton icon="undo" size="sm" tip={t('top.undo')} kbd="ctrl+z" disabled={!editor.history.canUndo} onClick={() => editor.undo()} />
      <IconButton icon="redo" size="sm" tip={t('top.redo')} kbd="ctrl+shift+z" disabled={!editor.history.canRedo} onClick={() => editor.redo()} />
      <HistoryMenu />
      <div class="divider v" />
      {right.map((it) => <Safe key={it.id} id={it.id} inline><it.component /></Safe>)}
      <div class="divider v" />
      <RoleSwitch />
      <WindowButton />
      <div class="seg topbar-lang" data-tip={t('top.lang')}>
        {['vi', 'en'].map((l) => <button type="button" key={l} class={lang === l ? 'on' : ''} aria-pressed={lang === l} onClick={() => { setLang(l); editor.setUi({ lang: l }); }}>{l.toUpperCase()}</button>)}
      </div>
      <IconButton icon="command" size="sm" tip={t('top.palette')} kbd="ctrl+k" onClick={openPalette} />
    </header>
  );
}
