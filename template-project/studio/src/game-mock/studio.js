// Studio-only part of the MOCK game (test builds with `--game src/game-mock/index.js` use it instead of src/game/studio.js; never part of an ad): one example SchemaPanel (docs/SCHEMA_PANEL.md).
import { h } from 'preact';
import '../game/studio.js';
import { registerPanel } from '../app/core/registry.js';
import { registerStrings } from '../app/core/i18n.js';
import { SchemaPanel } from '../app/ui/SchemaPanel.jsx';

export const MOCK_FEEL = [
  { group: 'mock.feel.shot', key: 'mockFeel.power', label: 'mock.feel.power', min: 0, max: 2, step: 0.05, default: 1 },
  { group: 'mock.feel.shot', key: 'mockFeel.spin', label: 'mock.feel.spin', min: -1, max: 1, step: 0.5, default: 0 },
  { group: 'mock.feel.juice', key: 'mockFeel.shake', label: 'mock.feel.shake', min: 0, max: 10, step: 1, default: 3 },
  { group: 'mock.feel.juice', key: 'mockFeel.hitstop', label: 'mock.feel.hitstop', min: 0, max: 1, step: 1, default: 0 },
];
registerStrings('vi', { 'mock.feel.title': 'Cảm giác chơi (mock)', 'mock.feel.power': 'Lực bắn', 'mock.feel.spin': 'Xoáy', 'mock.feel.shake': 'Rung màn hình', 'mock.feel.hitstop': 'Khựng khi trúng', 'mock.feel.shot': 'Bắn', 'mock.feel.juice': 'Hiệu ứng' });
registerStrings('en', { 'mock.feel.title': 'Game feel (mock)', 'mock.feel.power': 'Shot power', 'mock.feel.spin': 'Spin', 'mock.feel.shake': 'Screen shake', 'mock.feel.hitstop': 'Hit stop', 'mock.feel.shot': 'Shot', 'mock.feel.juice': 'Juice' });
registerPanel({ id: 'mock-feel', slot: 'inspector', order: 90, group: 'tools', roles: ['ua', 'dev'], title: 'mock.feel.title', icon: 'sliders', component: () => h(SchemaPanel, { id: 'mock-feel', schema: MOCK_FEEL }) });
