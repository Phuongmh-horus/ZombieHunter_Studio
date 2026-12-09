// Video editor panel (VE role, dock Right): hide the UI of the PlayTest frame, record it, a LOCAL camera override, the hand cursor (2 images + pivot) and the project background.
// Everything but the background lives in the VE state (state.js): used while recording, never written to the project or the exported ad.
import { editor } from '../../core/editor.js';
import { useRole } from '../../core/role.js';
import { layout } from '../../shell/layout/store.js';
import { t } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { Section, Field, NumberField, TextField, Toggle, Button, IconButton, Select } from '../../ui/kit.jsx';
import { CameraForm, liveCam } from '../properties/Camera.jsx';
import { BackgroundSection } from '../properties/Properties.jsx';
import { camFromSettings, normalizeCam, sameCam } from '../properties/camera.mjs';
import { pickImage } from '../uiedit/webp.js';
import { ve, patchVe, camActive, HAND_SVG } from './state.js';
import { CAM1, MAX_CAMS, camById, addCam, removeCam, renameCam } from './ve.mjs';
import { editPivot } from './Pivot.jsx';
import { rec, startRecording, stopRecording } from './record.js';

export function RecordButton({ size }) {
  useTopic('ve', 'level');
  const role = useRole();
  if (!editor.level) return null;
  const on = rec.state !== 'idle', busy = rec.state === 'count' || rec.state === 'save';
  const label = t(rec.state === 'save' ? 've.rec.saving' : on ? 've.rec.stop' : 've.rec.start');
  return (
    <Button size={size} variant={rec.state === 'rec' ? 'danger' : role === 'dev' && !size ? 'ghost' : 'primary'} aria-label={busy ? t(rec.state === 'save' ? 've.rec.saving' : 've.rec.preparing') : label} aria-busy={busy} icon={rec.state === 'rec' ? 'stop' : 'play'} data-ve="record" data-tour="ve-record" data-state={rec.state} disabled={busy}
      onClick={(e) => (on ? stopRecording(e.currentTarget.ownerDocument.defaultView) : startRecording())}>{rec.state === 'save' ? t('ve.rec.saving') : busy ? (rec.count ? String(rec.count) : '…') : label}</Button>
  );
}

function HandImage({ label, k, pk }) {
  const src = ve.hand[k] || (k === 'clicked' && ve.hand.normal) || HAND_SVG;
  const pick = async () => { const r = await pickImage(); if (r) patchVe((x) => { x.hand[k] = r.dataUrl; }); };
  const pivot = async () => { const p = await editPivot(src, ve.hand[pk]); if (p) patchVe((x) => { x.hand[pk] = p; }); };
  return (
    <Field label={label}>
      <div class="ve-hand-row">
        <img class="ve-thumb" src={src} alt="" />
        <Button size="sm" onClick={pick} data-ve={'hand-' + k}>{t('ve.hand.import')}</Button>
        <Button size="sm" variant="ghost" icon="target" onClick={pivot} data-ve={'pivot-' + k}>{t('ve.hand.pivot')}</Button>
        <IconButton icon="x" size="sm" tip={t('ve.hand.reset')} disabled={!ve.hand[k]} onClick={() => patchVe((x) => { x.hand[k] = ''; })} />
      </div>
    </Field>
  );
}

let selCam = CAM1;   // the camera the form below edits (a view choice, not saved)
/** the Scene Editor selects a camera by clicking it (service ve.camApi) */
export const selectVeCam = (id) => { selCam = id; editor.emit('ve'); };
export const selectedVeCam = () => selCam;

function CameraBlock() {
  const hook = editor.adapter.camera, scene = editor.service('scene');
  if (!hook) return null;
  if (!ve.cams.some((c) => c.id === selCam)) selCam = CAM1;
  const cur = camById(ve, selCam), active = camActive(selCam);
  const cam = active ? normalizeCam(cur.cam) : camFromSettings(editor.settings, hook, liveCam());
  const setCam = (c) => patchVe((x) => { camById(x, selCam).cam = c; });
  const edit = (patch) => setCam(normalizeCam({ ...cam, ...patch }, cam));
  const fromScene = () => {
    const c = scene && scene.viewAsGameCamera();
    if (c) setCam(c); else editor.toast(t('ve.cam.noscene'), { kind: 'warning' });
  };
  const add = () => {
    const next = addCam(ve, active ? cur.cam : cam);
    if (!next) { editor.toast(t('ve.cam.max', { n: MAX_CAMS }), { kind: 'warning' }); return; }
    selCam = next.cams[next.cams.length - 1].id;
    patchVe((x) => { x.cams = next.cams; });
  };
  const remove = () => { const id = selCam; selCam = CAM1; patchVe((x) => { x.cams = removeCam(x, id).cams; }); };
  const rename = (v) => patchVe((x) => { x.cams = renameCam(x, selCam, v).cams; });
  return (
    <Section id="ve-cam" title={t('ve.cam')} icon="camera">
      <div class="ve-hand-row" data-ve="cam-list">
        <span data-ve="cam-select"><Select value={selCam} options={ve.cams.map((c) => ({ value: c.id, label: c.name }))} onChange={(v) => { selCam = v; editor.emit('ve'); }} /></span>
        <IconButton icon="plus" size="sm" tip={t('ve.cam.add')} onClick={add} data-ve="cam-add" />
        <IconButton icon="x" size="sm" tip={t('ve.cam.remove')} disabled={selCam === CAM1} onClick={remove} data-ve="cam-remove" />
      </div>
      <Field label={t('ve.cam.name')}><TextField value={cur.name} data-ve="cam-name" onChange={rename} /></Field>
      <div class="hint" data-ve="cam-state">{t(active ? 've.cam.on' : 've.cam.off')}</div>
      {scene && <div class="ve-hand-row"><Button size="sm" icon="target" onClick={fromScene} data-ve="cam-scene">{t('ve.cam.scene')}</Button></div>}
      <CameraForm cam={cam} edit={edit} dirty={!sameCam(cam, hook.defaults)} onReset={() => setCam(normalizeCam(hook.defaults))} id="ve-camera" resetId="ve-cam-reset" />
    </Section>
  );
}

export function VideoEditorPanel() {
  useTopic('ve', 'level', 'settings', 'services');
  return (
    <div class="ve-panel" data-ve="panel">
      <Section id="ve-view" title={t('ve.view')} icon="eye">
        <Field label={t('ve.hideui')} tip={t('ve.hideui.tip')}><Toggle value={ve.hideUi} onChange={(v) => patchVe((x) => { x.hideUi = v; })} tip={t('ve.hideui.tip')} /></Field>
        <Field label={t('ve.rec')}><RecordButton /></Field>
        <div class="ve-hand-row"><Button size="sm" icon="play" data-ve="open-recorder" onClick={() => layout.reveal('recorder')}>{t('rc.cmd.open')}</Button></div>
        <div class="hint">{t('ve.rec.hint')}</div>
      </Section>
      <CameraBlock />
      <Section id="ve-hand" title={t('ve.hand')} icon="hand">
        <div data-ve="hand">
          <Field label={t('ve.hand.show')}><Toggle value={ve.hand.on} onChange={(v) => patchVe((x) => { x.hand.on = v; })} /></Field>
          <Field label={t('ve.hand.size')}><NumberField value={ve.hand.size} min={24} max={400} step={4} precision={0} unit="px" onChange={(v) => patchVe((x) => { x.hand.size = v; })} /></Field>
          <HandImage label={t('ve.hand.normal')} k="normal" pk="pn" />
          <HandImage label={t('ve.hand.clicked')} k="clicked" pk="pc" />
          <div class="hint">{t('ve.hand.hint')}</div>
        </div>
      </Section>
      {editor.level && <BackgroundSection />}
    </div>
  );
}
