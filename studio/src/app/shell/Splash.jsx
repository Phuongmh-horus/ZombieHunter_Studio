import { useEffect, useState } from 'preact/hooks';
import { Emitter } from '../core/events.js';
import { t } from '../core/i18n.js';
import studioConfig from '../../../studio.config.json';
const BRAND = (() => { const w = String(studioConfig.name || '').toUpperCase().split(/\s+/); return [w[0] || '', w.slice(1).join(' ')]; })();   // display name of the product (studio.config.json)

export const bootBus = new Emitter();
export const bootState = { p: 0, step: 'splash.unzip', error: null };
export const setBoot = (p, step, error) => { bootState.p = p; if (step) bootState.step = step; if (error) bootState.error = error; bootBus.emit('p'); };

export function Splash() {
  const [, force] = useState(0);
  useEffect(() => bootBus.on('p', () => force((x) => x + 1)), []);
  return (
    <div class={`splash ${bootState.error ? 'err' : ''}`}>
      <div class="splash-in">
        <svg width="84" height="84" viewBox="0 0 32 32" class="splash-logo"><defs><linearGradient id="sg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#46e6ff" /><stop offset="1" stop-color="#9a6bff" /></linearGradient></defs>
          <path d="M16 2.5l11.3 6.5v14L16 29.5 4.7 23V9z" fill="none" stroke="url(#sg)" stroke-width="1.6" stroke-linejoin="round" />
          <path d="M11 11.5h6.2a4.5 4.5 0 010 9H11z" fill="url(#sg)" opacity=".92" /><circle cx="22.5" cy="16" r="1.5" fill="#fff" /></svg>
        <div class="display splash-title">{BRAND[0]} <span>{BRAND[1]}</span></div>
        <div class="splash-tag">{t('splash.tag')}</div>
        <div class="progress splash-bar" style={{ '--p': bootState.p }}><i /></div>
        <div class="splash-step">{bootState.error ? <span style="color:var(--err)">{t('err.boot')}: {String(bootState.error.message || bootState.error)}</span> : t(bootState.step)}</div>
      </div>
    </div>
  );
}
