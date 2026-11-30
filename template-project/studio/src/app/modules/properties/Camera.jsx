// Camera section: edits a normalized Cam (camera.mjs) and writes it through GameAdapter.camera (or settings.camera). Every edit is ONE undo step; the viewport's renderer
// follows through the module's settings listener (index.js: renderer.setCamera, or a renderer rebuild when the projection changed).
import { editor } from '../../core/editor.js';
import { t } from '../../core/i18n.js';
import { useTopic } from '../../core/hooks.js';
import { Field, NumberField, Segmented, Slider, IconButton } from '../../ui/kit.jsx';
import { PROJECTIONS, LIMITS, normalizeCam, sameCam, camFromSettings, camToSettings, camResetMap } from './camera.mjs';
import './strings.js';

const label = () => t('pr.cam.title');
export const liveCam = () => { const r = editor.vp && editor.vp.gameRenderer; try { return r && typeof r.gameCamera === 'function' ? r.gameCamera() : null; } catch (e) { return null; } };

export function CameraSection() {
  useTopic('settings', 'viewport');
  const hook = editor.adapter.camera;
  if (!hook) return null;
  const cam = camFromSettings(editor.settings, hook, liveCam());
  const edit = (patch, co) => {
    const map = camToSettings(normalizeCam({ ...cam, ...patch }, cam), hook, editor.settings), paths = Object.keys(map);
    if (paths.length === 1) editor.patch('settings', paths[0], map[paths[0]], { label: label(), coalesce: 'cam.' + co });
    else if (paths.length) editor.patchMany('settings', map, { label: label() });
  };
  const dirty = typeof hook.toSettings === 'function' ? !sameCam(cam, hook.defaults) : editor.settings.camera !== undefined;
  return <CameraForm cam={cam} edit={edit} dirty={dirty} onReset={() => editor.patchMany('settings', camResetMap(hook, editor.settings), { label: label() })} />;
}

/** the fields of a Cam: `edit(patch, coalesceKey)` receives one change, `onReset` the reset button. The project camera (above) and the video editor's local override both render it. */
export function CameraForm({ cam, edit, dirty, onReset, id = 'camera', resetId = 'cam-reset' }) {
  const vec = (k, step, unit) => (
    <div class="pr-xyz">{[0, 1, 2].map((i) => <NumberField scrub={'XYZ'[i]} value={cam[k][i]} step={step} precision={2} unit={unit} min={k === 'rotation' ? -360 : LIMITS.position[0]} max={k === 'rotation' ? 360 : LIMITS.position[1]}
      onChange={(v) => { const n = cam[k].slice(); n[i] = v; edit({ [k]: n }, k + i); }} />)}</div>
  );
  const ortho = cam.projection === 'orthographic';
  return (
    <div data-pr={id}>
      <div class="pr-row pr-head"><span class="grow" /><IconButton icon="restart" size="sm" disabled={!dirty} tip={t('pr.cam.reset')} onClick={onReset} data-pr={resetId} /></div>
      <Field label={t('pr.cam.proj')}>
        <Segmented value={cam.projection} onChange={(v) => edit({ projection: v }, 'projection')} options={PROJECTIONS.map((v) => ({ value: v, label: t(v === 'perspective' ? 'pr.cam.persp' : 'pr.cam.ortho') }))} />
      </Field>
      <Field stack label={t("pr.cam.pos")} tip={t('pr.cam.pos.tip')}>{vec('position', 0.1, 'm')}</Field>
      <Field stack label={t("pr.cam.rot")} tip={t('pr.cam.rot.tip')}>{vec('rotation', 0.5, '°')}</Field>
      {ortho
        ? <Field label={t('pr.cam.size')} tip={t('pr.cam.size.tip')}><Slider value={cam.orthSize} min={0.5} max={60} step={0.1} precision={2} unit="m" onInput={(v) => edit({ orthSize: v }, 'orthSize')} /></Field>
        : <Field label={t('pr.cam.fov')}><Slider value={cam.fov} min={LIMITS.fov[0]} max={LIMITS.fov[1]} step={0.5} precision={1} unit="°" onInput={(v) => edit({ fov: v }, 'fov')} /></Field>}
      <Field label={t('pr.cam.clip')} tip={t('pr.cam.clip.tip')}>
        <div class="pr-xyz two">
          <NumberField scrub="N" value={cam.near} step={0.05} precision={3} min={LIMITS.near[0]} max={LIMITS.near[1]} onChange={(v) => edit({ near: v }, 'near')} />
          <NumberField scrub="F" value={cam.far} step={1} precision={1} min={LIMITS.far[0]} max={LIMITS.far[1]} onChange={(v) => edit({ far: v }, 'far')} />
        </div>
      </Field>
      <div class="hint">{t('pr.cam.hint')}</div>
    </div>
  );
}
