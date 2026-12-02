import { useEffect, useState } from 'preact/hooks';
import { i18n, getLang } from '../core/i18n.js';
import { useTopic } from '../core/hooks.js';
import { FloatingHosts } from '../ui/overlay.jsx';
import { ViewportPanel } from '../viewport/ViewportPanel.jsx';
import { TopBar } from './TopBar.jsx';
import { ToolRail } from './ToolRail.jsx';
import { StatusBar } from './StatusBar.jsx';
import { ZoneView, FloatLayer, MaxLayer, DropLayer, VAR, zonePx } from './layout/Dock.jsx';
import { useUiMode } from '../core/uimode.js';
import { useRole } from '../core/role.js';
import { askRoleOnce } from './RoleSwitch.jsx';
import { layout } from './layout/store.js';
import { registry } from '../core/registry.js';

const BOTTOM_HEAD = 36;                              // the bottom zone keeps its header bar when shut

/** the shell: top bar | tool rail | left dock | centre (top dock, viewport, bottom dock) | right dock | status bar, plus floats */
export function App() {
  useTopic('ui', 'layout', 'registry', 'selection', 'uimode');
  const [lang, setLang] = useState(getLang());
  useEffect(() => i18n.on('lang', setLang), []);
  const [, resize] = useState(0);
  useEffect(() => { const f = () => { layout.fit(); resize((n) => n + 1); }; addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const L = layout.get();
  const ui = useUiMode(), role = useRole();
  useEffect(() => { askRoleOnce(); }, []);
  const vars = {};
  const tools = registry.list('tools').length > 0;
  if (!tools) vars['--tool-w'] = '0px';   // a game without viewport tools (gridless) gets no empty rail; the cell stays for drag.js edge strips
  if (L) {
    for (const z of ['left', 'right', 'top', 'bottom']) {
      const shown = L.zones[z].open && layout.tabsOf(z).length > 0;
      const px = shown ? zonePx(z, layout.sizeOf(z)) : z === 'bottom' && layout.tabsOf(z).length ? BOTTOM_HEAD : 0;
      vars[VAR[z]] = px + 'px';
    }
  }
  return (
    <div class="app" style={vars} data-uimode={ui} data-role={role}>
      <div class="area top" key={'t' + lang}><TopBar /></div>
      <div class="area tool" key={'r' + lang} data-tour={tools ? undefined : 'toolrail'}>{tools && <ToolRail />}</div>
      <ZoneView zone="left" />
      <div class="area centre">
        <ZoneView zone="top" />
        <div class="area view" data-tour="view"><ViewportPanel /></div>
        <ZoneView zone="bottom" />
      </div>
      <ZoneView zone="right" />
      <div class="area stat" key={'s' + lang}><StatusBar /></div>
      <FloatLayer />
      <MaxLayer />
      <DropLayer />
      <FloatingHosts />
    </div>
  );
}
