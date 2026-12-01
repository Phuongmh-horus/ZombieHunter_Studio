// Properties panel (dock Right): a column of sections, each one a registerSlot item of the slot `properties.section` ({ id, order, roles, component, when }), so a game or another
// module adds, replaces or removes a section without this file knowing it. Stage is only a host for the slot `properties.stage` and hides while nothing is plugged into it.
import { t } from '../../core/i18n.js';
import { editor } from '../../core/editor.js';
import { useTopic } from '../../core/hooks.js';
import { Section, Empty } from '../../ui/kit.jsx';
import { Slot, useSlotFilled } from '../../shell/Slot.jsx';
import { BackgroundEditor, useBackgroundStyle } from './Background.jsx';
import { backgroundOf } from '../../../shared/background.mjs';
import { AudioSection } from './Audio.jsx';
import { CameraSection } from './Camera.jsx';
import './strings.js';

export function StageSection() {
  if (!useSlotFilled('properties.stage')) return null;
  return <Section id="pr-stage" title={t('pr.stage.title')} icon="flag"><div data-pr="stage"><Slot name="properties.stage" /></div></Section>;
}

export function BackgroundSection() {
  const style = useBackgroundStyle();
  useTopic('settings');
  return (
    <Section id="pr-bg" title={t('pr.bg.title')} icon="image">
      <BackgroundEditor />
      <div class="pr-bgprev" data-pr="bgprev" style={style} />
      <Slot name="properties.background.extra" ctx={{ mode: backgroundOf(editor.settings).mode }} />
    </Section>
  );
}

export const AudioBlock = () => <Section id="pr-audio" title={t('pr.au.title')} icon="volume"><AudioSection /></Section>;
export const CameraBlock = () => <Section id="pr-camera" title={t('pr.cam.title')} icon="camera"><CameraSection /></Section>;

export function PropertiesPanel() {
  useTopic('selection', 'level');   // sections that follow the selection (`selected`) re-filter
  return <div class="pr-panel" data-pr="panel"><Slot name="properties.section" fallback={<Empty icon="sliders" title={t('pr.empty')} />} /></div>;
}
