import { editor } from '../core/editor.js';
import { registry } from '../core/registry.js';
import { t } from '../core/i18n.js';
import { useTopic } from '../core/hooks.js';
import { IconButton } from '../ui/kit.jsx';

export function ToolRail() {
  useTopic('tool', 'registry');
  const tools = registry.list('tools');
  const groups = [];
  for (const tl of tools) { const g = groups[groups.length - 1]; if (g && g.id === tl.group) g.items.push(tl); else groups.push({ id: tl.group, items: [tl] }); }
  return (
    <nav class="toolrail" data-tour="toolrail">
      {groups.map((g, gi) => (
        <div class="tgroup" key={g.id + gi}>
          {g.items.map((tl) => <IconButton key={tl.id} icon={tl.icon} size="lg" on={editor.tool === tl.id} tip={t(tl.label)} kbd={tl.shortcut} onClick={() => editor.setTool(tl.id)} />)}
        </div>
      ))}
    </nav>
  );
}
