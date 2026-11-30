// Recorder panel (like Unity's Recorder window, Movie recorders only): START / STOP and the frame rate on top, the list of recorders on the left (checkbox = on),
// the selected recorder's Input / Output Format / Output File on the right. Rules and storage: recorder.mjs, record.js.
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { Section, Field, NumberField, TextField, Toggle, Button, IconButton, Select } from '../../ui/kit.jsx';
import { RecordButton } from './VideoEditor.jsx';
import { ve } from './state.js';
import { recorder, patchRec, codecSupport, rec, screenOf } from './record.js';
import { dirSupported, dirName, chooseDir, clearDir } from './outdir.js';
import { ROOT } from '../playtest/insts.js';
import { FPS, RES, RES_LABEL, WILDCARDS, addItem, removeItem, uniqueName, expandWildcards } from './recorder.mjs';

let sel = null;   // the recorder the form edits (a view choice, not saved)
const opts = (list, label) => list.map((v) => ({ value: v, label: label ? label(v) : String(v) }));
const gameSize = () => { const el = screenOf(ROOT); return el ? `${el.clientWidth}x${el.clientHeight}` : '?'; };

function previewName(item) {
  const ext = codecSupport()[item.codec].ext, name = (editor.ad && editor.ad.title) || editor.levelName || '';
  const cam = ve.cams.find((c) => c.id === item.camId);
  return expandWildcards(item.fileName, { recorder: item.name, take: item.take, project: name, product: name, scene: editor.levelName || '', resolution: item.res === 'game' ? gameSize() : `${item.res}p`, camera: item.source === 'camera' && cam ? cam.name : 'GameView', fps: recorder.fps }) + '.' + ext;
}

function Form({ item }) {
  const set = (k) => (v) => patchRec((r) => { r.items.find((i) => i.id === item.id)[k] = v; });
  const busy = rec.state !== 'idle', sup = codecSupport(), mp4Lost = item.codec === 'mp4' && sup.mp4.fellBack, cam = ve.cams.find((c) => c.id === item.camId);
  return (
    <div class="rc-form" data-rc="form">
      <Section id="rc-input" title={t('rc.input')} icon="camera">
        <Field label={t('rc.source')}><Select value={item.source} options={[{ value: 'game', label: t('rc.src.game') }, { value: 'camera', label: t('rc.src.cam') }]} onChange={set('source')} /></Field>
        {item.source === 'camera' && (
          <Field label={t('rc.camera')}>
            <span data-rc="camera"><Select value={cam ? item.camId : 'c1'} options={ve.cams.map((c) => ({ value: c.id, label: c.name }))} onChange={set('camId')} /></span>
          </Field>
        )}
        <Field label={t('rc.res')}><span data-rc="res"><Select value={item.res} options={opts(RES, (r) => (r === 'game' ? `${t('rc.res.game')} (${gameSize()})` : RES_LABEL[r]))} onChange={set('res')} /></span></Field>
        <Field label={t('rc.flip')}><Toggle value={item.flipY} onChange={set('flipY')} /></Field>
      </Section>
      <Section id="rc-format" title={t('rc.format')} icon="camera">
        <Field label={t('rc.codec')}><span data-rc="codec"><Select value={item.codec} options={[{ value: 'mp4', label: 'H.264 MP4' }, { value: 'webm', label: 'WebM' }]} onChange={set('codec')} /></span></Field>
        <Field label={t('rc.quality')}><Select value={item.quality} options={[{ value: 'low', label: t('rc.q.low') }, { value: 'med', label: t('rc.q.med') }, { value: 'high', label: t('rc.q.high') }]} onChange={set('quality')} /></Field>
        <Field label={t('rc.audio')}><Toggle value={item.audio} onChange={set('audio')} /></Field>
        {mp4Lost && <div class="hint rc-warn" data-rc="warn-mp4">{t('rc.fallback.hint')}</div>}
      </Section>
      <Section id="rc-file" title={t('rc.file')} icon="save">
        <Field label={t('rc.fileName')}>
          <div class="ve-hand-row">
            <TextField value={item.fileName} data-rc="fileName" onChange={set('fileName')} />
            <Select value="" options={[{ value: '', label: t('rc.wild') }, ...WILDCARDS.map((w) => ({ value: w, label: w }))]} onChange={(v) => v && set('fileName')(item.fileName + v)} />
          </div>
        </Field>
        <Field label={t('rc.path')}>
          {dirSupported() ? (
            <div class="ve-hand-row" data-rc="path">
              <span class={'ellipsis' + (dirName() ? '' : ' hint')} data-rc="dir">{dirName() || t('rc.path.none')}</span>
              <Button size="sm" icon="folder" disabled={busy} data-rc="dir-pick" onClick={(e) => chooseDir(e.currentTarget.ownerDocument.defaultView)}>{t(dirName() ? 'rc.path.change' : 'rc.path.pick')}</Button>
              {dirName() && <IconButton icon="x" size="sm" tip={t('rc.path.clear')} disabled={busy} data-rc="dir-clear" onClick={clearDir} />}
            </div>
          ) : <span class="hint" data-rc="dir">{t('rc.path.nosupport')}</span>}
        </Field>
        {dirSupported() && <div class="hint">{t('rc.path.hint')}</div>}
        <div class="hint" data-rc="preview">{previewName(item)}</div>
        <Field label={t('rc.take')}><NumberField value={item.take} min={1} max={9999} step={1} precision={0} onChange={set('take')} /></Field>
      </Section>
    </div>
  );
}

export function RecorderPanel() {
  useTopic('ve', 'recorder', 'level');
  if (!recorder.items.some((i) => i.id === sel)) sel = recorder.items[0] && recorder.items[0].id;
  const item = recorder.items.find((i) => i.id === sel), busy = rec.state !== 'idle';
  const add = () => { const next = addItem(recorder); if (next) { sel = next.items[next.items.length - 1].id; patchRec((r) => { r.items = next.items; }); } else editor.toast(t('rc.max'), { kind: 'warning' }); };
  const dup = () => { const next = item && addItem(recorder, item); if (next) { sel = next.items[next.items.length - 1].id; patchRec((r) => { r.items = next.items; }); } };
  const del = () => { const id = sel; sel = null; patchRec((r) => { r.items = removeItem(r, id).items; }); };
  const ren = (v) => patchRec((r) => { const it = r.items.find((i) => i.id === sel); if (it && v.trim()) it.name = uniqueName(r.items.filter((i) => i !== it), v.trim()); });
  return (
    <div class="rc-panel" data-rc="panel">
      <div class="rc-top">
        <RecordButton />
        <div class="rc-fps">
          <Field label={t('rc.playback')}><Select value={recorder.playback} options={[{ value: 'constant', label: t('rc.constant') }, { value: 'variable', label: t('rc.variable') }]} onChange={(v) => patchRec((r) => { r.playback = v; })} /></Field>
          <Field label={t('rc.fps')}><span data-rc="fps"><Select value={recorder.fps} options={opts(FPS)} onChange={(v) => patchRec((r) => { r.fps = Number(v); })} /></span></Field>
          <Field label={t('rc.cap')}><Toggle value={recorder.capFps} onChange={(v) => patchRec((r) => { r.capFps = v; })} /></Field>
        </div>
      </div>
      <div class="rc-body">
        <div class="rc-list" data-rc="list">
          <div class="ve-hand-row">
            <Button size="sm" icon="plus" disabled={busy} onClick={add} data-rc="add">{t('rc.add')}</Button>
            <IconButton icon="duplicate" size="sm" tip={t('rc.dup')} disabled={busy || !item} onClick={dup} data-rc="dup" />
            <IconButton icon="x" size="sm" tip={t('rc.del')} disabled={busy || !item} onClick={del} data-rc="del" />
          </div>
          {recorder.items.map((i) => (
            <div key={i.id} class={'rc-row' + (i.id === sel ? ' on' : '')} data-rc="item" data-id={i.id} onClick={() => { sel = i.id; editor.emit('recorder'); }}>
              <input type="checkbox" checked={i.on} disabled={busy} data-rc="on" onClick={(e) => e.stopPropagation()} onChange={(e) => patchRec((r) => { r.items.find((q) => q.id === i.id).on = e.currentTarget.checked; })} />
              <span class="ellipsis">{i.name}</span>
            </div>
          ))}
        </div>
        {item ? (
          <div class="rc-right">
            <Field label={t('rc.name')}><TextField value={item.name} data-rc="name" onChange={ren} /></Field>
            <div class="hint">{t('rc.type')}</div>
            <Form item={item} />
          </div>
        ) : <div class="hint rc-right">{t('rc.empty')}</div>}
      </div>
    </div>
  );
}
