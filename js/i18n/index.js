// Minimal i18n layer. Add `en.js` with the same keys and call setLocale('en').
import es from './es.js';

const dictionaries = { es };
let current = 'es';

export function setLocale(l) { if (dictionaries[l]) current = l; }
export function t(key, params = {}) {
  const s = dictionaries[current][key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (params[k] ?? ''));
}
