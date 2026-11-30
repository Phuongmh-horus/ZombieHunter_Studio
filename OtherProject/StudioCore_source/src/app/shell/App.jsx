import { useEffect, useState } from 'preact/hooks';
import { editor } from '../core/editor.js';
import { i18n, getLang } from '../core/i18n.js';
import { useTopic } from '../core/hooks.js';
import { FloatingHosts } from '../ui/overlay.jsx';
import { ViewportPanel } from '../viewport/ViewportPanel.jsx';
import { TopBar } from './TopBar.jsx';
import { ToolRail } from './ToolRail.jsx';
import { Inspector, Dock, Splitter } from './Panels.jsx';
import { StatusBar } from './StatusBar.jsx';

export function App() {
  useTopic('ui');
  const [lang, setLang] = useState(getLang());
  useEffect(() => i18n.on('lang', setLang), []);
  const ui = editor.ui;
  const style = { '--insp-w': (ui.inspectorOpen ? ui.inspectorW : 0) + 'px', '--dock-h': (ui.dockOpen ? ui.dockH : 40) + 'px' };
  return (
    <div class="app" style={style}>
      <div class="area top" key={'t' + lang}><TopBar /></div>
      <div class="area tool" key={'r' + lang}><ToolRail /></div>
      <div class="area view"><ViewportPanel /></div>
      <div class="area dock" key={'d' + lang}>
        {ui.dockOpen && <Splitter dir="h" value={ui.dockH} min={120} max={Math.max(260, innerHeight - 260)} invert onChange={(v) => editor.setUi({ dockH: v })} />}
        <Dock />
      </div>
      <div class={'area insp' + (ui.inspectorOpen ? '' : ' shut')} key={'i' + lang}>
        {ui.inspectorOpen && <Splitter dir="v" value={ui.inspectorW} min={280} max={Math.min(640, innerWidth - 500)} invert onChange={(v) => editor.setUi({ inspectorW: v })} />}
        {ui.inspectorOpen && <Inspector />}
      </div>
      <div class="area stat" key={'s' + lang}><StatusBar /></div>
      <FloatingHosts />
    </div>
  );
}
