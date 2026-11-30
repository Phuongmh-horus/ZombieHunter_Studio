// Read-only, studio-only asset overrides. Export always uses the original bank.
import { editor } from './editor.js';
export function previewBank() {
  const bank = editor.assets?.bank, hook = editor.adapter?.studio?.previewBank;
  return bank && hook ? hook(bank, editor.settings) : bank;
}
export function previewUiDoc(doc) {
  const hook = editor.adapter?.studio?.previewUiDoc;
  return hook ? hook(doc, editor.assets?.bank, editor.settings) : doc;
}
