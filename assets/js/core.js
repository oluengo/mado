/* Mado — núcleo compartido por el blog y el admin.
   Nostr (bech32, relays), configuración, caché, temas, texto e idioma. */
(function () {
'use strict';
/* ---------- Copias propias (MAD-008) ----------
   El código publicado en oluengo.github.io/mado/ solo funciona en ese dominio (el blog de su autor).
   Si otra web lo carga desde allí, no arranca y explica cómo tener una copia propia. En una copia
   propia (fork o zip) el código se sirve desde otro dominio y esto no hace nada. */
const MADO_HOME = 'oluengo.github.io';
const madoLocked = src => {
  let host = ''; try { host = new URL(src || '', location.href).hostname; } catch {}
  if (host !== MADO_HOME || location.hostname === MADO_HOME) return false;
  const L = {
    es: ['Esta web carga Mado desde otro sitio. Descarga tu propia copia', 'Descargar Mado'],
    ca: ["Aquest web carrega Mado des d'un altre lloc. Descarrega la teva pròpia còpia", 'Descarregar Mado'],
    en: ['This website loads Mado from another site. Download your own copy', 'Download Mado'],
    it: ['Questo sito carica Mado da un altro sito. Scarica la tua copia', 'Scarica Mado'],
    de: ['Diese Website lädt Mado von einer anderen Seite. Lade deine eigene Kopie herunter', 'Mado herunterladen']
  };
  const t = L[(navigator.language || 'en').slice(0, 2).toLowerCase()] || L.en;
  const show = () => { document.body.innerHTML = `<div style="max-width:520px;margin:15vh auto;padding:24px;font:16px/1.5 system-ui,sans-serif;color:#1d1d1f"><p>${t[0]}.</p><p><a href="https://github.com/oluengo/mado/releases/latest" style="color:#7b3fe4">${t[1]} →</a></p></div>`; };
  if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  return true;
};
if (madoLocked(document.currentScript && document.currentScript.src)) return;
const Mado = {};

/* ---------- Ubicación del código ----------
   Mado puede ejecutarse desde otra carpeta (instancia ligera): el código, los temas, diseños
   y tipografías se cargan desde donde está este archivo, y config.json desde la página. */
Mado.BASE = (() => {
  if (typeof window.MADO_BASE === 'string') return window.MADO_BASE;
  const src = document.currentScript && document.currentScript.src;
  return src ? src.replace(/assets\/js\/core\.js(\?.*)?$/, '') : '';
})();
// Borrador del admin, uno por carpeta (plantilla e instancias no se mezclan).
Mado.draftKey = href => 'mado-draft:' + new URL('./', href).pathname;
Mado.url = p => /^(https?:|data:|\/)/.test(p) ? p : Mado.BASE + p;

/* ---------- Configuración por defecto ---------- */
Mado.DEFAULTS = {
  version: 2,
  author: { npub: '' },
  relays: ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net', 'wss://relay.snort.social'],
  // La configuración vive en Nostr (NIP-78). d vacío = automático: «mado:dominio/carpeta/».
  remoteConfig: { enabled: true, d: '' },
  content: {
    kinds: [30023, 1],       // 30023 = artículos (NIP-23), 1 = notas
    includeTags: [],         // solo publicaciones con estos hashtags
    tagMode: 'any',          // 'any' = alguno, 'all' = todos
    excludeTags: [],
    hideReplies: true,
    pinned: [],              // identificadores (d) o ids de evento
    maxPosts: 300
  },
  site: {
    url: '',                 // URL pública del blog (va firmada si se publica en Nostr)
    title: '', description: '', logo: '', fallbackAvatar: '', useProfile: true,
    theme: 'aurora', font: 'theme', colorMode: 'auto', modeToggle: true,
    layout: 'bento', lang: 'auto', langSwitch: false, dateFormat: 'long', perPage: 10, order: 'desc',
    showTags: true, showReadingTime: true, showSearch: true,
    excerptLength: 220, footer: ''
  },
  nav: { showAbout: true, socialGraph: false, graphMax: 100, sections: [], links: [] },
  // Filtro de etiquetas para el visitante (todo opcional, apagado por defecto).
  filters: {
    tagBar: false,           // barra de etiquetas sobre los listados para filtrar
    source: 'auto',          // 'auto' = las de content.includeTags (si hay varias) o las más usadas; 'custom' = las de "tags"
    tags: [],                // etiquetas propias (source: 'custom')
    max: 12,                 // máximo de etiquetas en la barra
    showCounts: true,        // número de publicaciones de cada etiqueta
    multi: false,            // permitir elegir varias a la vez
    multiMode: 'any',        // con varias: 'any' = alguna, 'all' = todas
    tagSearch: false         // buscador de etiquetas (en la barra)
  },
  // Interacciones de otras personas con cada publicación. Cada una se activa por separado (todas apagadas por defecto).
  interactions: {
    reactions: false,        // reacciones (kind 7)
    replies: false,          // número de respuestas
    replyList: false,        // texto de las respuestas (plegable), en la página de la publicación
    zaps: false,             // zaps (kind 9735): número y sats
    quotes: false,           // citas (notas que la mencionan)
    reposts: false,          // reposts (kind 6 / 16)
    inList: false            // mostrar los contadores también en la portada y los listados
  },
  // Canal RSS (feed.xml) y páginas para compartir, generados fuera del navegador por tools/static.mjs.
  feed: { enabled: true, items: 20 },
  // cacheMinutes: tiempo en que lo guardado se da por bueno sin consultar; cacheDays: cuánto se guarda en el
  // navegador para enseñarlo al instante mientras se actualiza (0 = no guardar nada).
  advanced: { cacheMinutes: 10, cacheDays: 7, timeoutMs: 7000, verifySignatures: true }
};

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
Mado.merge = (base, over) => {
  const out = isObj(base) ? { ...base } : {};
  if (!isObj(over)) return out;
  for (const k of Object.keys(over)) {
    out[k] = isObj(base && base[k]) && isObj(over[k]) ? Mado.merge(base[k], over[k]) : over[k];
  }
  return out;
};
Mado.clone = o => JSON.parse(JSON.stringify(o));

/* ---------- Almacenamiento local seguro ---------- */
Mado.store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} },
  clear(prefix) {
    try { Object.keys(localStorage).filter(k => k.startsWith(prefix)).forEach(k => localStorage.removeItem(k)); } catch {}
  }
};

/* ---------- Caché del navegador ----------
   Artículos, perfiles, interacciones y configuración se guardan con fecha para enseñarlos al instante
   y actualizarlos después desde los relays. Caducan a los advanced.cacheDays días; nada del visitante. */
const CACHE_PREFIXES = ['mado-cache:', 'mado-profile:', 'mado-profiles', 'mado-remote:', 'mado-ix:', 'mado-graph', 'mado-verify:', 'mado-relays:', 'mado-static:', 'mado-zapper:'];
Mado.cache = {
  // { data, ts, fresh } o null si no hay o ha caducado. fresh = más reciente que cacheMinutes.
  get(key, adv) {
    const c = Mado.store.get(key), days = adv && adv.cacheDays != null ? +adv.cacheDays : 7;
    if (!c || !c.ts) return null;
    const age = Date.now() - c.ts;
    if (days <= 0 || age > days * 864e5) { Mado.store.del(key); return null; }
    return { data: c.data, ts: c.ts, fresh: age < (adv ? +adv.cacheMinutes : 10) * 60000 };
  },
  // Guarda; si el navegador se queda sin espacio, borra lo menos importante y lo reintenta.
  set(key, data, adv) {
    if (adv && adv.cacheDays != null && +adv.cacheDays <= 0) return false;
    const v = { ts: Date.now(), data };
    if (Mado.store.set(key, v)) return true;
    ['mado-ix:', 'mado-graph', 'mado-profiles', 'mado-verify:'].forEach(p => Mado.store.clear(p));
    if (Mado.store.set(key, v)) return true;
    if (Array.isArray(data) && data.length > 20) return Mado.cache.set(key, data.slice(0, Math.floor(data.length / 2)), adv);
    return false;
  },
  clear() { CACHE_PREFIXES.forEach(p => Mado.store.clear(p)); }
};

/* ---------- bech32 (npub, naddr, nevent) ---------- */
const CH = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
function polymod(values) {
  let chk = 1;
  for (const v of values) {
    const b = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((b >> i) & 1) chk ^= GEN[i];
  }
  return chk;
}
const hrpExpand = h => [...[...h].map(c => c.charCodeAt(0) >> 5), 0, ...[...h].map(c => c.charCodeAt(0) & 31)];
function convert(data, from, to, pad) {
  let acc = 0, bits = 0; const out = [], max = (1 << to) - 1;
  for (const v of data) {
    acc = ((acc << from) | v) & 0xffffff; bits += from;
    while (bits >= to) { bits -= to; out.push((acc >> bits) & max); }
  }
  if (pad && bits > 0) out.push((acc << (to - bits)) & max);
  return out;
}
Mado.bech32Encode = (hrp, bytes) => {
  const data = convert(bytes, 8, 5, true);
  const chk = polymod([...hrpExpand(hrp), ...data, 0, 0, 0, 0, 0, 0]) ^ 1;
  const sum = [0, 1, 2, 3, 4, 5].map(i => (chk >> (5 * (5 - i))) & 31);
  return hrp + '1' + [...data, ...sum].map(v => CH[v]).join('');
};
Mado.bech32Decode = str => {
  const s = str.trim().toLowerCase(), p = s.lastIndexOf('1');
  if (p < 1) throw Error('bech32');
  const hrp = s.slice(0, p);
  const data = [...s.slice(p + 1)].map(c => { const i = CH.indexOf(c); if (i < 0) throw Error('bech32'); return i; });
  if (data.length < 6 || polymod([...hrpExpand(hrp), ...data]) !== 1) throw Error('bech32');
  return { hrp, bytes: convert(data.slice(0, -6), 5, 8, false) };
};
const toHex = b => b.map(x => x.toString(16).padStart(2, '0')).join('');
const fromHex = h => h.match(/.{2}/g).map(x => parseInt(x, 16));

Mado.npubToHex = input => {
  const s = String(input || '').trim().toLowerCase().replace(/^nostr:/, '');
  if (/^[0-9a-f]{64}$/.test(s)) return s;
  const { hrp, bytes } = Mado.bech32Decode(s);
  if (hrp === 'npub' && bytes.length === 32) return toHex(bytes);
  if (hrp === 'nprofile') { // TLV: tipo 0 = pubkey
    for (let i = 0; i < bytes.length;) { const t = bytes[i], l = bytes[i + 1]; if (t === 0 && l === 32) return toHex(bytes.slice(i + 2, i + 34)); i += 2 + l; }
  }
  throw Error('npub');
};
Mado.hexToNpub = hex => Mado.bech32Encode('npub', fromHex(hex));
const tlv = (t, bytes) => [t, bytes.length, ...bytes];
Mado.naddr = (kind, pubkey, d) => Mado.bech32Encode('naddr', [
  ...tlv(0, [...new TextEncoder().encode(d)]), ...tlv(2, fromHex(pubkey)),
  ...tlv(3, [(kind >>> 24) & 255, (kind >>> 16) & 255, (kind >>> 8) & 255, kind & 255])
]);
Mado.nevent = (id, pubkey) => Mado.bech32Encode('nevent', [...tlv(0, fromHex(id)), ...tlv(2, fromHex(pubkey))]);

/* ---------- Firmas (NIP-01) ---------- */
// Se rechaza todo evento cuyo id o firma no cuadren. Si falta la librería, no se acepta nada.
Mado.verifySignatures = true;
Mado.verifyEvent = e => !Mado.verifySignatures || !!(window.NostrVerify && window.NostrVerify.verifyEvent(e));

/* ---------- Relays ---------- */
// Consulta uno o varios filtros en varios relays y devuelve los eventos únicos con firma válida.
Mado.query = (relays, filter, { timeout = 7000 } = {}) => new Promise(resolve => {
  relays = (relays || []).filter(Mado.relayUsable);
  const events = new Map(), socks = [], filters = Array.isArray(filter) ? filter : [filter];
  let pending = relays.length, finished = false, timer;
  const finish = () => {
    if (finished) return; finished = true; clearTimeout(timer);
    socks.forEach(s => { try { s.close(); } catch {} });
    resolve([...events.values()]);
  };
  timer = setTimeout(finish, timeout);
  if (!pending) return finish();
  relays.forEach(url => {
    let closed = false;
    const done = () => { if (closed) return; closed = true; if (--pending <= 0) finish(); };
    let ws; try { ws = new WebSocket(url); } catch { return done(); }
    socks.push(ws);
    const sub = 'mado' + Math.random().toString(36).slice(2, 9);
    ws.onopen = () => ws.send(JSON.stringify(['REQ', sub, ...filters]));
    ws.onmessage = m => {
      let d; try { d = JSON.parse(m.data); } catch { return; }
      if (d[0] === 'EVENT' && d[1] === sub && d[2] && d[2].id && !events.has(d[2].id) && Mado.verifyEvent(d[2])) events.set(d[2].id, d[2]);
      else if ((d[0] === 'EOSE' || d[0] === 'CLOSED') && d[1] === sub) { try { ws.send(JSON.stringify(['CLOSE', sub])); } catch {} done(); }
    };
    ws.onerror = done; ws.onclose = done;
  });
});

// Pide eventos por tandas (paginando con "until") hasta llegar a "max". Cada relé se pagina por su
// cuenta (MAD-015): con todos a la vez, el "until" de uno hacía saltarse eventos de otro.
Mado.fetchMany = async (relays, filter, max = 300, timeout = 7000) => {
  const all = new Map();
  await Promise.all([...new Set((relays || []).filter(Mado.relayUsable))].map(async relay => {
    let until, got = 0;
    for (let round = 0; round < 10 && got < max; round++) {
      const f = { ...filter, limit: Math.min(200, max - got) };
      if (until) f.until = until;
      const batch = await Mado.query([relay], f, { timeout });
      let oldest = Infinity;
      for (const e of batch) { if (e.created_at < oldest) oldest = e.created_at; if (!all.has(e.id)) all.set(e.id, e); }
      got += batch.length;
      if (!batch.length || batch.length < f.limit || !isFinite(oldest)) break;
      until = oldest - 1;
    }
  }));
  return [...all.values()].sort((a, b) => b.created_at - a.created_at).slice(0, max);
};

// Publica un evento firmado. Devuelve { url: {ok, msg} }.
Mado.publish = (relays, event, timeout = 7000) => new Promise(resolve => {
  relays = (relays || []).filter(Mado.relayUsable);
  const results = {}; let pending = relays.length, timer;
  const fin = () => { clearTimeout(timer); resolve(results); };
  timer = setTimeout(fin, timeout);
  if (!pending) return fin();
  relays.forEach(url => {
    let ws, ended = false;
    const done = (ok, msg) => { if (ended) return; ended = true; results[url] = { ok, msg }; try { ws && ws.close(); } catch {} if (--pending <= 0) fin(); };
    try { ws = new WebSocket(url); } catch { return done(false, 'error'); }
    ws.onopen = () => ws.send(JSON.stringify(['EVENT', event]));
    ws.onmessage = m => { let d; try { d = JSON.parse(m.data); } catch { return; } if (d[0] === 'OK' && d[1] === event.id) done(!!d[2], d[3] || ''); };
    ws.onerror = () => done(false, 'error'); ws.onclose = () => done(false, 'closed');
  });
});

/* ---------- Configuración ---------- */
// Convierte configuraciones de la beta anterior (temas que incluían letra y estructura).
Mado.migrate = raw => {
  const c = Mado.clone(raw || {}), site = c.site || (c.site = {});
  const OLD = { minimal: ['violeta', 'mono', 'list'], revista: ['arena', 'serif', 'featured'], tarjetas: ['oceano', 'sans', 'grid'] };
  if (OLD[site.theme]) {
    const [t, f, l] = OLD[site.theme];
    site.theme = t;
    if (!site.font) site.font = f;
    if (!site.layout || site.layout === 'auto') site.layout = l;
  }
  if (site.layout === 'auto') site.layout = 'list';
  // v1 -> v2: la configuración en Nostr pasa a ser la principal.
  if (!(c.version >= 2)) {
    if (c.remoteConfig) { c.remoteConfig.enabled = true; if (c.remoteConfig.d === 'mado-config') c.remoteConfig.d = ''; }
    if (c.nav) delete c.nav.showAllTags;
    c.version = 2;
  }
  return c;
};
/* ---------- Configuración en Nostr (NIP-78) ----------
   La web se identifica por su dominio y carpeta. Su npub sale de config.json, de
   <meta name="mado-npub"> o del NIP-05 «_» del dominio; sus relays, además, de la lista NIP-65. */
Mado.siteKey = href => { const u = new URL('./', href); return (u.host + u.pathname).toLowerCase(); };
// Identificadores (etiqueta d) que se buscan, por orden de preferencia.
Mado.configD = (cfg, href) => {
  const d = String(cfg.remoteConfig.d || '').trim();
  return d && d !== 'mado-config' ? [d] : ['mado:' + Mado.siteKey(href), 'mado-config'];
};
// Un relé sin cifrar (ws://) no se puede usar desde una página con https: el navegador lo bloquea
// y marca la web como «No es seguro». Se deja fuera sin intentarlo (0.12.2).
Mado.relayUsable = r => /^wss:\/\//i.test(r || '') || (/^ws:\/\//i.test(r || '') && (location.protocol !== 'https:' || /^ws:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(r)));
Mado.mergeRelays = (...lists) => [...new Set(lists.flat().filter(r => /^wss?:\/\//i.test(r || '')).map(r => r.trim().replace(/\/+$/, '')))].filter(Mado.relayUsable).slice(0, 8);
// npub sin config.json: <meta name="mado-npub"> en la página, o el NIP-05 «_» del dominio.
Mado.findNpub = async (href, doc = document) => {
  const m = doc && doc.querySelector('meta[name="mado-npub"]');
  if (m && m.content.trim()) return m.content.trim();
  // Página en una subcarpeta (visor): la etiqueta está en el index.html de la web.
  if (doc === document && new URL('./', href).href !== new URL('./', location.href).href) {
    try {
      const h = await (await fetch(new URL('./', href), { cache: 'no-store' })).text();
      const v = (/<meta\s+name=["']mado-npub["']\s+content=["']([^"']+)["']/i.exec(h) || [])[1];
      if (v && v.trim() && !/…/.test(v)) return v.trim();
    } catch {}
  }
  try {
    const r = await fetch(new URL('/.well-known/nostr.json?name=_', href), { cache: 'no-store' });
    if (!r.ok) return '';
    const pk = ((await r.json()).names || {})._;
    return /^[0-9a-f]{64}$/i.test(pk || '') ? pk.toLowerCase() : '';
  } catch { return ''; }
};
const writeRelays = ev => ev ? ev.tags.filter(t => t[0] === 'r' && /^wss?:\/\//i.test(t[1] || '') && t[2] !== 'read').map(t => t[1]) : [];
const latestOf = list => list.sort((a, b) => b.created_at - a.created_at)[0];

// Busca la lista de relays (NIP-65) y la configuración de esta web en una sola consulta.
Mado.fetchRemoteConfig = async (cfg, href = location.href) => {
  const pk = Mado.npubToHex(cfg.author.npub), ds = Mado.configD(cfg, href);
  const timeout = Math.min(cfg.advanced.timeoutMs, 5000);
  const ask = relays => Mado.query(relays, [{ authors: [pk], kinds: [30078], '#d': ds, limit: 10 }, { authors: [pk], kinds: [10002], limit: 2 }], { timeout })
    .then(ev => ev.filter(e => e.pubkey === pk));
  const pick = ev => {
    for (const d of ds) {
      const e = latestOf(ev.filter(x => x.kind === 30078 && Mado.tag(x, 'd') === d));
      if (e) try { return { data: JSON.parse(e.content), event: e, d }; } catch {}
    }
    return null;
  };
  const known = (Mado.store.get('mado-relays:' + pk) || {}).data || [];
  let relays = Mado.mergeRelays(cfg.relays, known), ev = await ask(relays);
  const listed = writeRelays(latestOf(ev.filter(e => e.kind === 10002)));
  if (listed.length) Mado.store.set('mado-relays:' + pk, { ts: Date.now(), data: listed });
  let found = pick(ev);
  const extra = listed.filter(r => !relays.includes(r.replace(/\/+$/, '')));
  if (!found && extra.length) { ev = ev.concat(await ask(extra)); found = pick(ev); }
  return found ? { ...found, relays: Mado.mergeRelays(relays, listed) } : { data: null, relays: Mado.mergeRelays(relays, listed) };
};

// Aplica la configuración publicada en Nostr sobre cfg (gana a config.json). Devuelve info para mostrar.
Mado.applyRemote = (cfg, r) => {
  if (r.data) {
    const remote = Mado.migrate(r.data);
    Mado.signedSiteUrl = remote.site && remote.site.url || ''; // viene de un evento firmado por el autor
    delete remote.author; delete remote.remoteConfig;
    cfg = Mado.merge(cfg, remote);
  }
  if (!r.data || !(r.data.relays || []).length) cfg.relays = r.relays;
  return cfg;
};

// Orden: borrador del admin (?preview) > window.MADO_CONFIG > config.json (opcional); luego Nostr.
// `site`: dirección de la web cuando la página está en una subcarpeta.
Mado.loadConfig = async ({ preview = false, site = '' } = {}) => {
  const here = site ? new URL(site, location.href).href : location.href;
  let cfg = preview ? Mado.store.get(Mado.draftKey(location.href)) : null;
  const fromDraft = !!cfg; // vista previa sin borrador: se carga la configuración normal (también la de Nostr)
  if (!cfg && window.MADO_CONFIG) cfg = window.MADO_CONFIG;
  if (!cfg) {
    try { const r = await fetch(window.MADO_CONFIG_URL || new URL('config.json', here), { cache: 'no-store' }); cfg = r.ok ? await r.json() : {}; }
    catch { cfg = {}; }
  }
  cfg = Mado.merge(Mado.DEFAULTS, Mado.migrate(cfg));
  Mado.verifySignatures = cfg.advanced.verifySignatures !== false;
  if (preview && fromDraft) return cfg;
  if (!cfg.author.npub) cfg.author.npub = await Mado.findNpub(here);
  let pk; try { pk = Mado.npubToHex(cfg.author.npub); } catch { return cfg; }
  if (cfg.remoteConfig.enabled === false) return cfg;
  const key = 'mado-remote:' + pk + ':' + Mado.siteKey(here), adv = cfg.advanced;
  const cached = Mado.cache.get(key, adv);
  let r = cached ? cached.data : null;
  if (cached && !cached.fresh) {
    // Lo guardado se usa ya (carga al instante) y se actualiza por detrás para la próxima visita.
    const base = Mado.clone(cfg);
    Mado.fetchRemoteConfig(base, here).then(n => { if (n) Mado.cache.set(key, { data: n.data, relays: n.relays }, adv); }).catch(() => {});
  } else if (!cached) {
    try { r = await Mado.fetchRemoteConfig(cfg, here); } catch {}
    if (r) Mado.cache.set(key, { data: r.data, relays: r.relays }, adv);
  }
  if (r) cfg = Mado.applyRemote(cfg, r);
  Mado.verifySignatures = cfg.advanced.verifySignatures !== false;
  return cfg;
};

/* ---------- Verificación de propiedad ----------
   Los motivos de fallo son claves de texto (r_*) que traduce el admin.
   La web está verificada si el autor (con eventos firmados) la reclama:
   1) NIP-05: el perfil dice nombre@este-dominio y /.well-known/nostr.json de este dominio da su clave.
   2) Enlace firmado: el campo "website" del perfil, o site.url de la configuración NIP-78, apunta a esta web. */
Mado.normUrl = u => {
  if (!u) return '';
  try {
    const x = new URL(/^[a-z]+:\/\//i.test(u) ? u : 'https://' + u);
    return (x.host + x.pathname.replace(/\/[^/]*\.html?$/i, '/')).replace(/\/+$/, '').toLowerCase();
  } catch { return ''; }
};
// La reclamación cubre esta web si es la misma URL o una carpeta que la contiene.
Mado.urlCovers = (claim, here) => !!claim && !!here && (here === claim || here.startsWith(claim + '/'));
Mado.isLocal = () => !/^https?:$/.test(location.protocol) || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || !!window.MADO_BUNDLE;

Mado.checkNip05 = async (nip05, pk, onlyHost) => {
  const m = String(nip05 || '').trim().toLowerCase().match(/^([a-z0-9._-]+)@([a-z0-9.-]+\.[a-z]{2,})$/);
  if (!m) return { ok: false, reason: 'r_noNip05' };
  const [, name, domain] = m;
  if (onlyHost && domain !== onlyHost.toLowerCase()) return { ok: false, reason: 'r_nip05Other', arg: domain, domain };
  try {
    const r = await fetch(`https://${domain}/.well-known/nostr.json?name=${encodeURIComponent(name)}`, { cache: 'no-store' });
    if (!r.ok) return { ok: false, reason: 'r_noJson', arg: domain, domain };
    const j = await r.json(), names = j && j.names || {};
    const v = names[name] || names[Object.keys(names).find(k => k.toLowerCase() === name)];
    return v && v.toLowerCase() === pk ? { ok: true, id: `${name}@${domain}`, domain } : { ok: false, reason: 'r_jsonNoKey', domain };
  } catch { return { ok: false, reason: 'r_jsonErr', arg: domain, domain }; }
};

// here = URL normalizada del blog; host = dominio donde debe estar el NIP-05.
Mado.checkOwnership = async ({ pk, profile, signedUrl, here, host }) => {
  const res = { verified: false, method: '', detail: '', checks: [] };
  const n = await Mado.checkNip05(profile && profile.nip05, pk, host);
  res.checks.push({ method: 'nip05', ...n });
  if (n.ok) return { ...res, verified: true, method: 'nip05', detail: n.id };
  const site = profile && Mado.normUrl(profile.website);
  const w = Mado.urlCovers(site, here);
  res.checks.push({ method: 'website', ok: w, reason: site ? (w ? '' : 'r_websiteOther') : 'r_noWebsite', arg: site });
  if (w) return { ...res, verified: true, method: 'website', detail: site };
  const s = Mado.normUrl(signedUrl), ok78 = Mado.urlCovers(s, here);
  res.checks.push({ method: 'nip78', ok: ok78, reason: s ? (ok78 ? '' : 'r_nip78Other') : 'r_noNip78', arg: s });
  if (ok78) return { ...res, verified: true, method: 'nip78', detail: s };
  return res;
};

/* ---------- Temas y modo claro/oscuro ---------- */
Mado.loadThemes = async () => {
  if (window.MADO_THEMES) return window.MADO_THEMES;
  try { const r = await fetch(Mado.url('themes/themes.json'), { cache: 'no-store' }); return await r.json(); }
  catch { return [{ id: 'violeta', name: 'Violeta' }]; }
};
// Un tema es solo una paleta de colores (claro y oscuro).
Mado.applyTheme = theme => {
  document.querySelectorAll('[data-mado-theme]').forEach(n => n.remove());
  const css = window.MADO_THEMES_CSS && window.MADO_THEMES_CSS[theme.id];
  let n;
  if (css) { n = document.createElement('style'); n.textContent = css; }
  else { n = document.createElement('link'); n.rel = 'stylesheet'; n.href = Mado.url(`themes/${theme.id}/theme.css`); }
  n.dataset.madoTheme = ''; document.head.appendChild(n);
};

/* ---------- Tipografía ---------- */
Mado.loadFonts = async () => {
  if (window.MADO_FONTS) return window.MADO_FONTS;
  try { const r = await fetch(Mado.url('fonts/fonts.json'), { cache: 'no-store' }); return await r.json(); }
  catch { return [{ id: 'mono', body: 'ui-monospace, monospace', head: 'ui-monospace, monospace', size: '15px' }]; }
};
// Letra de la web: la elegida o, con 'theme' (de serie), la que recomienda el tema (themes.json, campo font).
Mado.pickFont = (cfg, themes, fonts) => {
  let id = cfg.site.font;
  if (!id || id === 'theme') { const t = themes.find(x => x.id === cfg.site.theme) || themes[0] || {}; id = t.font; }
  return fonts.find(f => f.id === id) || fonts.find(f => f.id === 'sans') || fonts[0];
};
Mado.applyFont = font => {
  document.querySelectorAll('[data-mado-font]').forEach(n => n.remove());
  if (!font) return;
  if (font.href) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = font.href; l.dataset.madoFont = ''; document.head.appendChild(l); }
  const st = document.documentElement.style;
  st.setProperty('--font-body', font.body); st.setProperty('--font-head', font.head || font.body);
  if (font.size) st.setProperty('--fs', font.size);
  document.body.className = document.body.className.replace(/\bfont-\S+/g, '').trim();
  document.body.classList.add('font-' + font.id);
};

/* ---------- Diseños (estructura de la página) ----------
   Cada diseño vive en layouts/<id>/ (layout.js + layout.css) y se registra con
   Mado.registerLayout(id, { shell, list, item, options }). See docs/layouts.md. */
Mado._layouts = {};
Mado.registerLayout = (id, def) => { Mado._layouts[id] = def || {}; };
Mado.loadLayouts = async () => {
  if (window.MADO_LAYOUTS) return window.MADO_LAYOUTS;
  try { const r = await fetch(Mado.url('layouts/layouts.json'), { cache: 'no-store' }); return await r.json(); }
  catch { return [{ id: 'list', name: 'List' }]; }
};
Mado.loadScript = src => loadScript(src);
const loadScript = src => new Promise(res => {
  const s = document.createElement('script'); s.src = src; s.onload = () => res(true); s.onerror = () => res(false); document.head.appendChild(s);
});
// Carga (si hace falta) y aplica un diseño. Si falla, usa el diseño de lista integrado.
Mado.useLayout = async id => {
  if (!Mado._layouts[id] && !window.MADO_BUNDLE) await loadScript(Mado.url(`layouts/${id}/layout.js`));
  if (!Mado._layouts[id]) id = 'list';
  document.querySelectorAll('[data-mado-layout]').forEach(n => n.remove());
  const css = window.MADO_LAYOUTS_CSS && window.MADO_LAYOUTS_CSS[id];
  let n;
  if (css != null) { n = document.createElement('style'); n.textContent = css; }
  else { n = document.createElement('link'); n.rel = 'stylesheet'; n.href = Mado.url(`layouts/${id}/layout.css`); }
  n.dataset.madoLayout = ''; document.head.appendChild(n);
  document.body.className = document.body.className.replace(/\blayout-\S+/g, '').trim();
  document.body.classList.add('layout-' + id);
  return { id, ...Mado.LAYOUT_DEFAULTS, ...Mado._layouts[id], options: { pinFirst: true, ...(Mado._layouts[id].options || {}) } };
};
// Estructura por defecto: cabecera, contenido y pie en una columna.
Mado.LAYOUT_DEFAULTS = {
  shell: p => `<div class="mado-wrap">
    <header class="mado-header"><div class="mado-top">${p.brand}${p.tools}</div>${p.nav}${p.search}</header>
    ${p.main}${p.footer}</div>`,
  list: (items, ctx) => `<div class="mado-list">${items.map(ctx.item).join('')}</div>`
};
Mado.registerLayout('list', {});
Mado.initMode = mode => {
  const m = Mado.store.get('mado-mode') || mode;
  if (m === 'light' || m === 'dark') document.documentElement.dataset.theme = m;
  else delete document.documentElement.dataset.theme;
};
// Icono del botón de tema (MAD-017): luna en claro (pasar a oscuro) y sol en oscuro. Lo elige la CSS.
Mado.modeIcons = (n = 16) => `<svg class="mado-i-moon" viewBox="0 0 24 24" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>` +
  `<svg class="mado-i-sun" viewBox="0 0 24 24" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`;
Mado.toggleMode = () => {
  const r = document.documentElement;
  const dark = r.dataset.theme ? r.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  r.dataset.theme = dark ? 'light' : 'dark';
  Mado.store.set('mado-mode', r.dataset.theme);
};

/* Avatar por defecto si el perfil no tiene imagen: el icono Nostrich de SovrynMatt
   (https://github.com/SovrynMatt/Nostr-Website-Button-Design, libre de uso; ver CREDITS.md).
   Si ese archivo no está, se usa el avestruz dibujado aquí abajo. */
Mado.DEFAULT_AVATAR = window.MADO_DEFAULT_AVATAR || Mado.url('assets/img/nostrich.png');
Mado.OSTRICH = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#efe9df"/><path d="M8 64c2-11 10-18 24-18s22 7 24 18z" fill="#5f5751"/><path d="M14 64c3-8 9-12 18-12s15 4 18 12z" fill="#746a62"/><path d="M28.5 50c1.6-9 1.4-18 .2-26l6.4-.6c1.1 8.6 1.1 17.6-.4 26.8z" fill="#e7cdb6"/><ellipse cx="33.5" cy="19" rx="8.5" ry="7.4" fill="#e7cdb6"/><path d="M40.5 17.2c4.3-.4 7.8.4 10 2.2-2.6 1.6-6.4 2.3-10.4 1.8z" fill="#d8a56f"/><path d="M40.6 19.6l9.4-.2" stroke="#b9854f" stroke-width=".8" stroke-linecap="round"/><circle cx="36.3" cy="17.4" r="2.6" fill="#2b2622"/><circle cx="37.1" cy="16.6" r=".8" fill="#fff"/><path d="M33.2 14.2c1.4-.9 3.4-1 4.9-.3" stroke="#2b2622" stroke-width=".9" fill="none" stroke-linecap="round"/><path d="M27 13.5c.6-2.5 2.4-3.8 4.2-4.1M30 12c1-1.9 2.6-2.8 4.3-2.8" stroke="#8a7e74" stroke-width="1" fill="none" stroke-linecap="round"/></svg>');

// Si una imagen de avatar falla: primero el avatar por defecto configurado, luego el avestruz.
Mado.avatarFallback = (img, fallback) => {
  if (!img) return;
  img.onerror = () => {
    const next = fallback && img.getAttribute('src') !== fallback ? fallback : Mado.OSTRICH;
    if (img.getAttribute('src') === Mado.OSTRICH) { img.onerror = null; return; }
    img.src = next;
  };
};

/* ---------- Texto ---------- */
Mado.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
Mado.tag = (e, k) => (e.tags.find(t => t[0] === k) || [])[1];
// Borrados (NIP-09, kind 5) de un autor: `e` borra ese evento; `a` borra las versiones de esa
// coordenada hasta la fecha del borrado (una versión nueva con el mismo identificador vuelve a verse).
Mado.deletions = (events, pubkey) => {
  const ids = new Map(), coords = new Map();
  events.forEach(e => {
    if (e.kind !== 5 || (pubkey && e.pubkey !== pubkey)) return;
    e.tags.forEach(t => {
      if (t[0] === 'e' && t[1]) ids.set(t[1], e.pubkey);
      else if (t[0] === 'a' && t[1] && t[1].split(':')[1] === e.pubkey) coords.set(t[1], Math.max(coords.get(t[1]) || 0, e.created_at));
    });
  });
  return {
    has(e) {
      if (ids.get(e.id) === e.pubkey) return true; // solo el propio autor puede borrar
      if (e.kind < 30000 || e.kind >= 40000) return false;
      const c = `${e.kind}:${e.pubkey}:${Mado.tag(e, 'd') || ''}`;
      return coords.has(c) && e.created_at <= coords.get(c);
    }
  };
};
Mado.normTag = t => String(t || '').trim().replace(/^#/, '').toLowerCase();

const NOSTR_ID = /nostr:((?:npub|nprofile|note|nevent|naddr)1[02-9ac-hj-np-z]+)/g;
/* ---------- Menciones (MAD-018) ----------
   nostr:npub…, nostr:nprofile…, y npub…/nprofile… sueltos o con @ delante → «@Nombre» con enlace a
   njump.me. No dentro de una dirección ni de `código` (antes no puede ir letra, número, / = . : @ - ni acento grave). El nombre sale
   de Mado.profiles (hex → perfil kind 0), que rellena quien usa core.js; si no está, el npub corto. */
const MENTION_SRC = String.raw`(?<![\w/=.:@\x60-])(?:nostr:|@)?((?:npub1[02-9ac-hj-np-z]{58}|nprofile1[02-9ac-hj-np-z]{20,}))(?![a-z0-9])`;
Mado.profiles = {};
Mado.mentionHex = id => { try { return Mado.npubToHex(id); } catch { return ''; } };
Mado.mentionName = hex => {
  const p = Mado.profiles[hex], n = p && String(p.display_name || p.name || '').replace(/\s+/g, ' ').trim();
  return n ? (n.length > 48 ? n.slice(0, 47) + '…' : n) : '';
};
Mado.mentionLabel = hex => '@' + (Mado.mentionName(hex) || Mado.hexToNpub(hex).slice(0, 12) + '…');
const mentionHtml = (id, hex) => `<a class="mado-mention" href="https://njump.me/${id}" data-pk="${hex}" target="_blank" rel="noopener">${Mado.esc(Mado.mentionLabel(hex))}</a>`;
const mentionEl = (id, hex) => { const a = document.createElement('a'); a.className = 'mado-mention'; a.href = 'https://njump.me/' + id; a.dataset.pk = hex; a.target = '_blank'; a.rel = 'noopener'; a.textContent = Mado.mentionLabel(hex); return a; };
// Pone el nombre a las menciones de root que aún no lo tienen: una sola consulta para todos los que
// falten (o caducados: un día). Al llegar, solo cambia el texto de cada enlace. opts: relays, timeout, save.
const mentionAsked = new Map(); // hex → consulta en curso o hecha
Mado.mentionText = text => String(text || '').replace(new RegExp(MENTION_SRC, 'g'), (m, id) => { const h = Mado.mentionHex(id); return h ? Mado.mentionLabel(h) : m; });
Mado.mentionKeys = text => [...new Set([...String(text || '').matchAll(new RegExp(MENTION_SRC, 'g'))].map(m => Mado.mentionHex(m[1])).filter(Boolean))];
Mado.fillMentions = async (root, opts = {}) => {
  const links = root ? [...root.querySelectorAll('a.mado-mention[data-pk]')] : [];
  const keys = [...new Set([...links.map(a => a.dataset.pk), ...(opts.keys || [])])], day = 864e5;
  const want = keys.filter(k => !mentionAsked.has(k) && (!Mado.profiles[k] || Date.now() - (Mado.profiles[k]._t || 0) > day)).slice(0, 150);
  const before = new Map(keys.map(k => [k, Mado.mentionLabel(k)]));
  if (want.length && (opts.relays || []).length) {
    const q = (async () => {
      try {
        const metas = await Mado.query(opts.relays, { kinds: [0], authors: want }, { timeout: opts.timeout || 5000 });
        metas.filter(m => want.includes(m.pubkey)).sort((a, b) => a.created_at - b.created_at).forEach(m => {
          try { const j = JSON.parse(m.content); Mado.profiles[m.pubkey] = { ...(Mado.profiles[m.pubkey] || {}), name: j.name, display_name: j.display_name, picture: j.picture, _t: Date.now() }; } catch {}
        });
      } catch {}
      want.forEach(k => { if (!Mado.profiles[k]) Mado.profiles[k] = { _t: Date.now() }; });
      if (opts.save) opts.save();
    })();
    want.forEach(k => mentionAsked.set(k, q));
  }
  // También espera a las consultas que ya estaban en curso para estas claves (una sola por clave).
  await Promise.all([...new Set(keys.map(k => mentionAsked.get(k)).filter(Boolean))]);
  const doc = root || (typeof document !== 'undefined' && document.querySelector ? document : null);
  if (!doc || !doc.querySelectorAll) return;
  doc.querySelectorAll('a.mado-mention[data-pk]').forEach(a => { const t = Mado.mentionLabel(a.dataset.pk); if (a.textContent !== t) a.textContent = t; });
  // Resúmenes ya pintados con el npub corto: se cambia solo ese texto (sin repintar).
  const swap = [...before].filter(([k, t]) => Mado.mentionLabel(k) !== t);
  if (!swap.length || !doc.createTreeWalker) return;
  const w = doc.createTreeWalker(doc.body || doc, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement && n.parentElement.closest('a.mado-mention, code, pre, script, style, textarea') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const texts = []; while (w.nextNode()) if (w.currentNode.nodeValue.includes('@npub1')) texts.push(w.currentNode);
  texts.forEach(t => { let v = t.nodeValue; swap.forEach(([k, old]) => { v = v.split(old).join(Mado.mentionLabel(k)); }); if (v !== t.nodeValue) t.nodeValue = v; });
};

// Texto plano (resúmenes, títulos de notas). Las direcciones se quitan con las comillas, paréntesis o
// < > que las rodean (MAD-017), y las menciones quedan como «@Nombre» (MAD-018).
const URL_WRAPPED = /(["'“‘«(\[<]\s*)?https?:\/\/[^\s<>"'`]*[^\s<>"'`.,;:!?)\]](\s*[”’»"')\]>])?/g;
Mado.stripMd = s => String(s || '')
  .replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ')
  .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(URL_WRAPPED, ' ').replace(/<[^>]+>/g, ' ')
  .replace(new RegExp(MENTION_SRC, 'g'), (m, id) => { const h = Mado.mentionHex(id); return h ? ' \u0001' + h + '\u0002 ' : m; })
  .replace(NOSTR_ID, ' ')
  .replace(/^#{1,6}\s+/gm, '').replace(/[*_~>|-]+|#+(?![\p{L}\p{N}_])/gu, ' ').replace(/\(\s*\)|\[\s*\]|""|''/g, ' ')
  .replace(/\u0001([0-9a-f]{64})\u0002/g, (m, h) => Mado.mentionLabel(h))
  .replace(/\s+([,.;:!?])/g, '$1').replace(/\s+/g, ' ').trim();

/* ---------- Imágenes y vídeos ----------
   Se reconocen por la extensión o por la etiqueta imeta (NIP-92), que da el tipo MIME
   de enlaces sin extensión. Los vídeos se muestran parados: el visitante los activa. */
const IMG_EXT = /\.(png|jpe?g|gif|webp|avif|svg)(?:[?#]\S*)?$/i;
const VID_EXT = /\.(mp4|m4v|webm|mov|ogv|ogg)(?:[?#]\S*)?$/i;
// imeta: [["imeta", "url https://…", "m video/mp4", …], …] → { url: mime }
Mado.imeta = e => {
  const out = {};
  (e.tags || []).filter(t => t[0] === 'imeta').forEach(t => {
    let url = '', mime = '';
    t.slice(1).forEach(f => { const i = String(f).indexOf(' '); const k = f.slice(0, i), v = f.slice(i + 1); if (k === 'url') url = v; if (k === 'm') mime = v; });
    if (url && mime) out[url] = mime.toLowerCase();
  });
  return out;
};
Mado.mediaType = (url, media) => {
  const raw = String(url || '').replace(/&amp;/g, '&'), mime = media && media[raw];
  if (mime) return mime.startsWith('video/') ? 'video' : mime.startsWith('image/') ? 'image' : '';
  return VID_EXT.test(raw) ? 'video' : IMG_EXT.test(raw) ? 'image' : '';
};
// src ya escapado para HTML. "#t=0.1" hace que Safari muestre el primer fotograma.
const videoHtml = src => `<video class="mado-media mado-video" src="${src}${src.includes('#') ? '' : '#t=0.1'}" controls preload="metadata" playsinline></video>`;
const imageHtml = src => `<img class="mado-media" src="${src}" alt="" loading="lazy">`;

/* YouTube: se muestra la miniatura con un botón de play; el reproductor (youtube-nocookie)
   solo se carga cuando el visitante lo pulsa. Así no se conecta con YouTube antes de tiempo. */
Mado.youtube = url => {
  let u; try { u = new URL(String(url).replace(/&amp;/g, '&')); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = '', short = false;
  if (host === 'youtu.be') id = u.pathname.slice(1);
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const p = u.pathname.split('/').filter(Boolean);
    if (p[0] === 'watch') id = u.searchParams.get('v') || '';
    else if (['shorts', 'embed', 'live', 'v'].includes(p[0])) { id = p[1] || ''; short = p[0] === 'shorts'; }
  }
  if (!/^[\w-]{11}$/.test(id)) return null;
  const t = u.searchParams.get('t') || u.searchParams.get('start') || '';
  const m = String(t).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  const start = m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  return { id, start, short };
};
Mado.playLabel = 'Play';
const youtubeHtml = y => `<span class="mado-yt${y.short ? ' mado-yt-short' : ''}" data-yt="${y.id}" data-start="${y.start}" role="button" tabindex="0" aria-label="${Mado.esc(Mado.playLabel)} (YouTube)">` +
  `<img src="https://i.ytimg.com/vi/${y.id}/hqdefault.jpg" alt="" loading="lazy"><span class="mado-yt-play" aria-hidden="true"></span></span>`;
// Sustituye la miniatura por el reproductor. Se llama al pulsar (ver blog.js).
Mado.playYoutube = el => {
  const id = el.dataset.yt, start = +el.dataset.start || 0;
  if (!/^[\w-]{11}$/.test(id)) return;
  const f = document.createElement('iframe');
  f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${start ? '&start=' + start : ''}`;
  f.title = 'YouTube'; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true;
  f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  el.replaceChildren(f); el.classList.add('is-playing'); el.removeAttribute('role'); el.removeAttribute('tabindex');
};

// Direcciones permitidas en el HTML de los artículos: las de DOMPurify y además nostr:.
const URI_OK = /^(?:(?:(?:f|ht)tps?|mailto|tel|nostr):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i;
const NOSTR_ONE = /^nostr:((?:npub|nprofile|note|nevent|naddr)1[02-9ac-hj-np-z]+)$/;
const njumpA = (id, text) => { const a = document.createElement('a'); a.href = 'https://njump.me/' + id; a.target = '_blank'; a.rel = 'noopener'; a.textContent = text; return a; };
// [texto](nostr:…) → enlace a njump.me con su texto; nostr:… suelto → enlace corto. Nunca dentro de código.
function nostrLinks(root) {
  root.querySelectorAll('a[href^="nostr:"]').forEach(a => {
    const m = a.getAttribute('href').match(NOSTR_ONE);
    if (m) { a.href = 'https://njump.me/' + m[1]; a.target = '_blank'; a.rel = 'noopener'; } else a.removeAttribute('href');
  });
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement && n.parentElement.closest('code, pre, a') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const texts = []; while (walker.nextNode()) texts.push(walker.currentNode);
  const re = new RegExp(MENTION_SRC + '|' + NOSTR_ID.source, 'g');
  texts.forEach(t => {
    re.lastIndex = 0; if (!re.test(t.nodeValue)) return; re.lastIndex = 0;
    const frag = document.createDocumentFragment(); let last = 0, m;
    while ((m = re.exec(t.nodeValue))) {
      const hex = m[1] && Mado.mentionHex(m[1]), id = m[1] || m[2];
      // Parece un npub pero no lo es: con nostr: delante, enlace corto como antes; si no, se deja como texto.
      if (m[1] && !hex && !m[0].startsWith('nostr:')) continue;
      frag.append(t.nodeValue.slice(last, m.index), hex ? mentionEl(id, hex) : njumpA(id, id.slice(0, 14) + '…'));
      last = m.index + m[0].length;
    }
    frag.append(t.nodeValue.slice(last)); t.replaceWith(frag);
  });
}

Mado.md = (src, media) => {
  const s = String(src || '');
  if (!(window.marked && window.DOMPurify)) return `<div class="mado-text">${Mado.linkify(src, null, media)}</div>`;
  const tpl = document.createElement('template');
  // breaks: un salto de línea simple se respeta (<br>), como lo escriben el editor y otras apps (MAD-010).
  // nostr: se deja pasar en los enlaces y se cambia después por njump.me (MAD-014).
  tpl.innerHTML = DOMPurify.sanitize(marked.parse(s, { breaks: true, gfm: true }), { ALLOWED_URI_REGEXP: URI_OK });
  nostrLinks(tpl.content);
  const video = url => { const v = document.createElement('video'); v.className = 'mado-media mado-video'; v.controls = true; v.preload = 'metadata'; v.playsInline = true; v.setAttribute('playsinline', ''); v.src = url.includes('#') ? url : url + '#t=0.1'; return v; };
  // ![](video.mp4) → reproductor
  tpl.content.querySelectorAll('img[src]').forEach(img => { if (Mado.mediaType(img.getAttribute('src'), media) === 'video') img.replaceWith(video(img.getAttribute('src'))); });
  tpl.content.querySelectorAll('a[href]').forEach(a => {
    const href = a.getAttribute('href'), type = Mado.mediaType(href, media), text = a.textContent.trim();
    // Solo enlaces «desnudos» (el texto es la propia URL): un enlace con texto propio se respeta.
    if (!/^https?:/i.test(href) || (text !== href && text !== href.replace(/^https?:\/\//, ''))) {
      if (/^https?:/i.test(href)) { a.target = '_blank'; a.rel = 'noopener'; }
      return;
    }
    const yt = Mado.youtube(href);
    if (yt) { const t = document.createElement('template'); t.innerHTML = youtubeHtml(yt); a.replaceWith(t.content); }
    else if (type === 'video') a.replaceWith(video(href));
    else if (type === 'image') { const i = document.createElement('img'); i.className = 'mado-media'; i.alt = ''; i.loading = 'lazy'; i.src = href; a.replaceWith(i); }
    else { a.target = '_blank'; a.rel = 'noopener'; }
  });
  return tpl.innerHTML;
};

// Texto plano de notas: enlaces, imágenes, vídeos, referencias nostr: y hashtags.
// Las direcciones se buscan en el texto sin escapar y cada trozo se escapa después (MAD-014):
// así "https://…" entre comillas o <https://…> no se llevan las comillas ni los signos.
const LINKIFY = new RegExp(String.raw`(https?:\/\/[^\s<>"'\x60]*[^\s<>"'\x60.,;:!?)\]])|` + MENTION_SRC + String.raw`|nostr:((?:npub|nprofile|note|nevent|naddr)1[02-9ac-hj-np-z]+)|(^|\s)#([\p{L}\p{N}_]+)`, 'gu');
Mado.linkify = (text, tagHref, media) => {
  const src = String(text == null ? '' : text); let out = '', last = 0, m;
  const re = new RegExp(LINKIFY.source, LINKIFY.flags);
  while ((m = re.exec(src))) {
    out += Mado.esc(src.slice(last, m.index)); last = m.index + m[0].length;
    const [, url, mid, nid0, pre, ht] = m, hex = mid && Mado.mentionHex(mid);
    if (mid && !hex && !m[0].startsWith('nostr:')) { out += Mado.esc(m[0]); continue; }
    const nid = nid0 || (mid && !hex ? mid : '');
    if (url) {
      const yt = Mado.youtube(url);
      if (yt) { out += youtubeHtml(yt); continue; }
      const type = Mado.mediaType(url, media), u = Mado.esc(url);
      if (type === 'image') out += imageHtml(u);
      else if (type === 'video') out += videoHtml(u);
      else out += `<a href="${u}" target="_blank" rel="noopener">${Mado.esc(url.replace(/^https?:\/\//, '').slice(0, 60))}</a>`;
    } else if (hex) out += mentionHtml(mid, hex);
    else if (nid) out += `<a href="https://njump.me/${nid}" target="_blank" rel="noopener">${nid.slice(0, 14)}…</a>`;
    else out += `${Mado.esc(pre)}<a class="mado-hashtag" href="${tagHref ? tagHref(ht) : '#'}">#${Mado.esc(ht)}</a>`;
  }
  return out + Mado.esc(src.slice(last));
};

Mado.readingTime = s => Math.max(1, Math.round(Mado.stripMd(s).split(' ').length / 220));

Mado.fmtDate = (ts, fmt, lang) => {
  const d = new Date(ts * 1000), loc = ((window.MADO_I18N || {}).LOCALES || {})[lang] || 'es-ES';
  if (fmt === 'short') return d.toLocaleDateString(loc);
  if (fmt === 'relative') {
    const diff = (ts * 1000 - Date.now()) / 1000, rtf = new Intl.RelativeTimeFormat(loc, { numeric: 'auto' });
    const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
    for (const [u, s] of units) if (Math.abs(diff) >= s) return rtf.format(Math.round(diff / s), u);
    return rtf.format(0, 'minute');
  }
  return d.toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' });
};

// Mes y año, p. ej. «octubre de 2026» (para la cronología).
Mado.fmtMonth = (ts, lang) => {
  const loc = ((window.MADO_I18N || {}).LOCALES || {})[lang] || 'es-ES';
  const s = new Date(ts * 1000).toLocaleDateString(loc, { month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/* ---------- Idiomas (textos en js/i18n.js) ---------- */
Mado.LANGS = () => (window.MADO_I18N || {}).LANGS || { es: 'Castellano' };
Mado.resolveLang = pref => {
  const L = Mado.LANGS();
  if (pref && L[pref]) return pref;
  const nav = (navigator.languages || [navigator.language || 'es']).map(l => String(l).slice(0, 2).toLowerCase());
  return nav.find(l => L[l]) || 'es';
};
// Texto que puede venir traducido como { es: '…', en: '…' }.
Mado.tr = (v, lang) => v && typeof v === 'object' ? (v[lang] || v.es || Object.values(v)[0] || '') : (v || '');
Mado.t = lang => { const B = (window.MADO_I18N || {}).BLOG || {}; return B[lang] || B.es; };
Mado.ta = lang => { const A = (window.MADO_I18N || {}).ADMIN || {}; return A[lang] || A.es; };

/* Proyecto original (mención en el pie). Puedes cambiarlo, aunque se agradece que lo mantengas. */
/* ---------- Interacciones (reacciones, respuestas, zaps, citas, reposts) ---------- */
// Importe de un zap en sats: primero la petición firmada (tag amount, msats), si no la factura bolt11.
Mado.zapSats = e => {
  try {
    const req = JSON.parse(Mado.tag(e, 'description') || '{}');
    const a = +((req.tags || []).find(t => t[0] === 'amount') || [])[1];
    if (a > 0) return Math.floor(a / 1000);
  } catch {}
  const m = /^ln(?:bc|tb|bcrt)(\d+)([munp]?)1/i.exec(Mado.tag(e, 'bolt11') || '');
  if (!m) return 0;
  const mult = { m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, '': 1 }[m[2].toLowerCase()];
  return Math.floor(+m[1] * mult * 1e8);
};

// Quién firma los recibos de zap del autor: la nostrPubkey de su servidor Lightning (NIP-57).
// Un recibo firmado por otra clave puede ser falso y no se cuenta (MAD-015). Se guarda un día.
Mado.zapSigner = async profile => {
  const p = profile || {}; let url = '';
  if (p.lud16 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.lud16.trim())) { const [n, d] = p.lud16.trim().split('@'); url = `https://${d}/.well-known/lnurlp/${encodeURIComponent(n)}`; }
  else if (p.lud06 && window.MadoNostr && MadoNostr.lnurlDecode) { try { url = MadoNostr.lnurlDecode(p.lud06.trim()); } catch {} }
  if (!/^https:\/\//.test(url)) return '';
  const key = 'mado-zapper:' + url, c = Mado.store.get(key);
  if (c && Date.now() - c.ts < 864e5) return c.pk || '';
  try {
    const j = await (await fetch(url, { credentials: 'omit' })).json();
    const pk = j && j.allowsNostr && /^[0-9a-f]{64}$/.test(j.nostrPubkey || '') ? j.nostrPubkey : '';
    Mado.store.set(key, { ts: Date.now(), pk }); return pk;
  } catch { return c ? c.pk || '' : ''; }
};

// Padre directo de una respuesta (NIP-10 / NIP-22): marca "reply", si no la última "e".
Mado.replyParent = e => {
  const es = e.tags.filter(t => t[0] === 'e' && t[1]);
  if (e.kind === 1111) return (es[0] || [])[1] || '';
  const r = es.find(t => t[3] === 'reply'), root = es.find(t => t[3] === 'root');
  if (r) return r[1];
  if (root) return root[1];
  const plain = es.filter(t => !t[3] || t[3] === '');
  return (plain[plain.length - 1] || [])[1] || '';
};

// Pide y clasifica las interacciones de varias publicaciones a la vez.
// posts: [{ id, coord? }] (coord = "30023:pubkey:d" en artículos). opts = cfg.interactions
// (+ zapSigner: la nostrPubkey de Mado.zapSigner; sin ella, los zaps no se cuentan).
// Devuelve { [id]: { reactions, emojis, replies: [eventos], zaps, sats, quotes, reposts } }.
Mado.fetchInteractions = async (relays, posts, opts, timeout = 7000) => {
  const out = {}, ids = [], coords = [], byRef = {};
  posts.forEach(p => {
    out[p.id] = { reactions: 0, emojis: {}, replies: [], zaps: 0, sats: 0, quotes: 0, reposts: 0, mine: false };
    ids.push(p.id); byRef[p.id] = p.id;
    if (p.coord) { coords.push(p.coord); byRef[p.coord] = p.id; }
  });
  if (!ids.length) return out;
  const kinds = [];
  if (opts.reactions) kinds.push(7);
  if (opts.replies || opts.replyList || opts.quotes) kinds.push(1);
  if (opts.replies || opts.replyList) kinds.push(1111);
  if (opts.reposts) kinds.push(6, 16);
  if (opts.zaps) kinds.push(9735);
  if (!kinds.length) return out;
  const filters = [{ kinds, '#e': ids, limit: 1000 }];
  if (coords.length) filters.push({ kinds, '#a': coords, limit: 1000 });
  if (kinds.includes(1111)) {
    filters.push({ kinds: [1111], '#E': ids, limit: 500 });
    if (coords.length) filters.push({ kinds: [1111], '#A': coords, limit: 500 });
  }
  if (opts.quotes) filters.push({ kinds: [1], '#q': [...ids, ...coords], limit: 500 });
  const events = await Mado.query(relays, filters, { timeout });
  const seen = {}; // reacciones y reposts: uno por persona y publicación
  for (const e of events) {
    const refs = new Map(); // id de publicación -> etiquetas que la señalan
    for (const t of e.tags) {
      const id = byRef[t[1]];
      if (id && 'eEaAq'.includes(t[0]) && t[0].length === 1) { if (!refs.has(id)) refs.set(id, []); refs.get(id).push(t); }
    }
    for (const [id, ts] of refs) {
      const o = out[id];
      if (e.kind === 7) {
        const c = (e.content || '+').trim() || '+';
        if (c === '-' || seen[`r${id}${e.pubkey}`]) continue;
        seen[`r${id}${e.pubkey}`] = 1; o.reactions++;
        if (opts.viewer && e.pubkey === opts.viewer) o.mine = true; // ya ha reaccionado quien visita
        const k = c === '+' ? '♥' : /^:[\w-]+:$/.test(c) ? '♥' : c.slice(0, 8);
        o.emojis[k] = (o.emojis[k] || 0) + 1;
      } else if (e.kind === 6 || e.kind === 16) {
        if (seen[`p${id}${e.pubkey}`]) continue;
        seen[`p${id}${e.pubkey}`] = 1; o.reposts++;
      } else if (e.kind === 9735) {
        // Solo los recibos firmados por el servidor Lightning del autor (opts.zapSigner).
        if (!opts.zapSigner || e.pubkey !== opts.zapSigner) continue;
        o.zaps++; o.sats += Mado.zapSats(e);
      } else if (e.kind === 1111) {
        o.replies.push(e);
      } else if (e.kind === 1) {
        // Cita: etiqueta q, o mención antigua (marca "mention"). Si no, es una respuesta.
        if (ts.some(t => t[0] === 'q' || t[3] === 'mention')) o.quotes++;
        else o.replies.push(e);
      }
    }
  }
  for (const id in out) out[id].replies.sort((a, b) => a.created_at - b.created_at);
  return out;
};

// Número corto: 1234 -> 1,2 k
Mado.fmtCount = (n, lang) => {
  const loc = ((window.MADO_I18N || {}).LOCALES || {})[lang] || 'es-ES';
  try { return new Intl.NumberFormat(loc, { notation: 'compact', maximumFractionDigits: 1 }).format(n); } catch { return String(n); }
};

/* ---------- Grafo social (página «Sobre mí») ---------- */
// A quién sigue el autor (kind 3), quién de ellos le sigue también y sus perfiles.
// Devuelve { follows, mutuals, nodes: [{ pk, name, picture, mutual }], links: [[a, b]] } con como mucho `max` nodos
// (mutuos primero). links = quién sigue a quién entre esas personas, sacado de las listas de los mutuos.
Mado.fetchSocialGraph = async (relays, pk, { max = 100, timeout = 7000 } = {}) => {
  const hex = /^[0-9a-f]{64}$/;
  const latest = list => list.sort((a, b) => b.created_at - a.created_at)[0];
  const contacts = latest((await Mado.query(relays, { kinds: [3], authors: [pk], limit: 3 }, { timeout })).filter(e => e.pubkey === pk));
  const follows = [...new Set((contacts ? contacts.tags : []).filter(t => t[0] === 'p' && hex.test(t[1] || '')).map(t => t[1]))].filter(k => k !== pk);
  if (!follows.length) return { follows: 0, mutuals: 0, nodes: [], links: [] };
  const chunks = (a, n) => { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };
  // Listas de contactos de quienes sigue que incluyen al autor = le siguen también.
  const back = await Mado.query(relays, chunks(follows, 250).map(c => ({ kinds: [3], authors: c, '#p': [pk] })), { timeout });
  const mutual = new Set(back.filter(e => follows.includes(e.pubkey) && e.tags.some(t => t[0] === 'p' && t[1] === pk)).map(e => e.pubkey));
  const chosen = [...follows.filter(k => mutual.has(k)), ...follows.filter(k => !mutual.has(k))].slice(0, Math.max(1, max));
  const metas = await Mado.query(relays, chunks(chosen, 150).map(c => ({ kinds: [0], authors: c })), { timeout });
  const prof = {};
  metas.sort((a, b) => a.created_at - b.created_at).forEach(m => { try { prof[m.pubkey] = JSON.parse(m.content); } catch {} });
  // Conexiones entre ellos: las listas de los mutuos ya han llegado completas en la consulta anterior.
  const inSet = new Set(chosen), seen = new Set(), links = [];
  for (const e of back) {
    if (!inSet.has(e.pubkey)) continue;
    for (const t of e.tags) {
      const o = t[1];
      if (t[0] !== 'p' || o === e.pubkey || !inSet.has(o)) continue;
      const id = e.pubkey < o ? e.pubkey + o : o + e.pubkey;
      if (!seen.has(id)) { seen.add(id); links.push([e.pubkey, o]); }
      if (links.length >= 1500) break;
    }
  }
  return {
    follows: follows.length, mutuals: mutual.size, links,
    nodes: chosen.map(k => { const p = prof[k] || {}; return { pk: k, name: String(p.display_name || p.name || '').slice(0, 60), picture: /^https:\/\//.test(p.picture || '') ? p.picture : '', mutual: mutual.has(k) }; })
  };
};

Mado.VERSION = '0.14.0';
Mado.PROJECT = { name: 'Mado', version: Mado.VERSION, url: 'https://github.com/oluengo/mado', npub: 'npub1vuf2g6s0mcjr34lhkg2vvtj4x65w29xn28nznw9fhcqcpyr4zc9q6myguj' };

window.Mado = Mado;
})();
