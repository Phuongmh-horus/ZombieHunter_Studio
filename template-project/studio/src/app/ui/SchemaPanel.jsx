// Generic knob panel (docs/SCHEMA_PANEL.md): sliders grouped by `group` from a plain description list, each writing settings.<key> through editor.patch.
//   registerPanel({ id: 'feel', slot: 'inspector', roles: ['ua', 'dev'], title: FEEL_TITLE, component: () => <SchemaPanel id="feel" schema={FEEL} /> })
// schema = [{ group, key /* path below settings */, label?, min, max, step, default }]; `label` and `group` may be i18n keys (a key without a string shows as written).
import { editor } from '../core/editor.js';
import { t, hasString } from '../core/i18n.js';
import { useTopic } from '../core/hooks.js';
import { Section, Slider, IconButton, Toggle, Field } from './kit.jsx';
import { groupsOf, valueOf, stored, isChanged, isToggle, setKnob, resetKnob, resetKnobs } from './schema.mjs';
import './schema-strings.js';

const text = (s) => (hasString(s) ? t(s) : s);

function Knob({ k }) {
  const label = text(k.label ?? k.key), v = valueOf(editor.settings, k), dirty = stored(editor.settings, k) !== undefined;
  return (
    <div data-schema-knob={k.key}>
      <Field label={label} tip={t('schema.default', { v: k.default })}>
        {isToggle(k) ? <Toggle value={v > 0} onChange={(on) => setKnob(editor, k, on ? 1 : 0, label)} /> : <Slider value={v} min={k.min} max={k.max} step={k.step} ticks={[k.default]} onInput={(x) => setKnob(editor, k, x, label)} />}
        <IconButton icon="restart" size="sm" disabled={!dirty} tip={t('schema.reset')} onClick={() => resetKnob(editor, k, t('schema.reset') + ': ' + label)} />
      </Field>
    </div>
  );
}

export function SchemaPanel({ schema, id = 'schema', hint }) {
  useTopic('settings');
  const changed = schema.filter((k) => isChanged(editor.settings, k)).length;
  return (
    <div class="schema-panel" data-schema={id}>
      {(hint || changed > 0) && <div class="hint" style="padding:8px 12px">{hint}{changed > 0 && <b data-schema-changed> {hint ? '· ' : ''}{t('schema.changed', { n: changed })}</b>}</div>}
      {groupsOf(schema).map(({ group, knobs }) => (
        <Section key={group} id={`sp-${id}-${group}`} title={text(group)} icon="sliders"
          actions={<IconButton icon="restart" size="sm" disabled={!knobs.some((k) => stored(editor.settings, k) !== undefined)} tip={t('schema.resetGroup')} data-schema-reset-group={group} onClick={() => resetKnobs(editor, knobs, t('schema.resetGroup') + ': ' + text(group))} />}>
          {knobs.map((k) => <Knob key={k.key} k={k} />)}
        </Section>
      ))}
    </div>
  );
}
