// Hash router: #/path/:param?query. No reloads, deep-linkable, works on static hosting.
const routes = [];
let notFound = null;
let current = null;

export function route(pattern, handler) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ re, keys, handler, pattern });
}
export function fallback(fn) { notFound = fn; }

export function parse(hash = location.hash) {
  const raw = hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  return { path: '/' + path, query: Object.fromEntries(new URLSearchParams(qs)) };
}

export function navigate(to, { replace = false } = {}) {
  const h = '#' + (to.startsWith('/') ? to : '/' + to);
  if (replace) history.replaceState(null, '', h); else if (location.hash !== h) location.hash = h; else resolve();
  if (replace) resolve();
}

export function currentRoute() { return current; }

export function resolve() {
  const { path, query } = parse();
  for (const r of routes) {
    const m = path.match(r.re);
    if (m) {
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      const prev = current;
      current = { path, params, query, pattern: r.pattern };
      r.handler({ params, query, prev });
      return;
    }
  }
  notFound?.({ path, query });
}

export function startRouter() { addEventListener('hashchange', resolve); resolve(); }
