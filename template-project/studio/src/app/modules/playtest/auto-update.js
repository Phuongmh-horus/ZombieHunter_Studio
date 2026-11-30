// Shared by every PlayTest host; this preference does not change exported game settings.
import { editor } from '../../core/editor.js';
let enabled = true;
export const autoUpdate = () => enabled;
export function setAutoUpdate(value) {
  if (enabled === !!value) return;
  enabled = !!value;
  editor.emit('playtest.autoUpdate', { enabled });
}
