// core.js en un entorno mínimo (como tools/static.mjs), con el WebSocket de Node.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
export function loadCore(url = 'https://blog.test/') {
  const mem = new Map();
  const sb = { console, crypto, fetch: globalThis.fetch, WebSocket, URL, URLSearchParams, TextEncoder, TextDecoder, setTimeout, clearTimeout, Promise,
    location: new URL(url), document: { currentScript: null, querySelector: () => null },
    localStorage: { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k), key: i => [...mem.keys()][i], get length() { return mem.size; } } };
  sb.window = sb; sb.globalThis = sb; vm.createContext(sb);
  for (const f of ['../../assets/js/vendor/nostr-verify.js', '../../assets/js/core.js']) vm.runInContext(readFileSync(new URL(f, import.meta.url), 'utf8'), sb, { filename: f });
  return sb;
}
