/* Mado — el blog público. Rutas con #/… para funcionar en GitHub Pages. */
(async function () {
'use strict';
if (!window.Mado) return; // código bloqueado en esta web (ver core.js)
const $ = s => document.querySelector(s);
const enc = encodeURIComponent;
const preview = new URLSearchParams(location.search).has('preview');
let cfg, T, pk, themes, layouts, fonts, layout, lang, listening = false, pendingOp = null, cur = null;
const state = { posts: [], profile: null, ready: false, error: null, sig: '', verify: null };

try { cfg = await Mado.loadConfig({ preview }); }
catch { document.body.innerHTML = '<p style="padding:24px;font-family:sans-serif">No se pudo leer config.json.</p>'; return; }
themes = await Mado.loadThemes();
layouts = await Mado.loadLayouts();
fonts = await Mado.loadFonts();

async function start() {
  // Idioma: ?lang=xx en la URL > configuración ('auto' = navegador).
  const q = new URLSearchParams(location.search).get('lang');
  lang = Mado.resolveLang(q && Mado.LANGS()[q] ? q : cfg.site.lang === 'auto' ? null : cfg.site.lang);
  T = Mado.t(lang);
  document.documentElement.lang = lang;
  Mado.initMode(cfg.site.colorMode);
  // Tres piezas independientes: tema (colores), tipografía y diseño (estructura).
  Mado.applyTheme(themes.find(t => t.id === cfg.site.theme) || themes[0]);
  Mado.applyFont(Mado.pickFont(cfg, themes, fonts));
  const want = cfg.site.layout;
  layout = await Mado.useLayout(layouts.some(l => l.id === want) ? want : 'list');
  if (!cfg.author.npub) return renderSetup();
  try { pk = Mado.npubToHex(cfg.author.npub); } catch { return renderSetup(T.badNpub); }
  renderShell();
  if (!listening) {
    listening = true;
    window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });
    // Vídeos de YouTube: se cargan solo al pulsar la miniatura (ratón o teclado).
    const play = e => { const el = e.target.closest && e.target.closest('.mado-yt:not(.is-playing)'); if (!el) return; e.preventDefault(); Mado.playYoutube(el); };
    document.addEventListener('click', play);
    // «Volver»: atrás en el historial si lo hay; si no, a la portada (sin código en el HTML: CSP, MAD-019).
    document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[data-back]'); if (a && history.length > 1) { e.preventDefault(); history.back(); } });
    // Avatar de Bento que no carga: el avestruz.
    document.addEventListener('error', e => { const i = e.target; if (i && i.tagName === 'IMG' && i.dataset.fallback === 'ostrich' && i.getAttribute('src') !== Mado.OSTRICH) i.src = Mado.OSTRICH; }, true);
    document.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') play(e); });
    document.addEventListener('click', onAct);
    // Vista previa del editor de artículos: se redibuja cuando el admin cambia el texto.
    if (preview) window.addEventListener('storage', e => { if (e.key === 'mado-post-preview' && /^#\/preview-post/.test(location.hash)) route(); });
    // Ir a las respuestas sin cambiar la ruta (#/post/…).
    document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('[data-ix-go]'); if (!a) return; e.preventDefault(); const r = $('#mado-replies'); if (r) { r.open = true; r.scrollIntoView({ behavior: 'smooth' }); } });
  }
  Mado.playLabel = T.playVideo;
  // Vuelta de Amber (firmar desde el blog): se guarda el resultado, se recupera la página y se retoma.
  if (/[?&]amber=/.test(location.search) && await loadVisitor()) {
    Mado.Signer.collect();
    const op = Mado.Signer.getOp();
    if (op && /^blog/.test(op.name || '')) {
      if (op.hash) try { history.replaceState(null, '', location.pathname + location.search + op.hash); } catch {}
      if (op.name === 'blog-login') Mado.Visitor.resume(op); else pendingOp = op;
    }
  }
  route();
  loadData();
  loadStatic();
}

/* ---------- Canal RSS y páginas para compartir (MAD-003/004) ----------
   tools/static.mjs genera feed.xml y p/<slug>/ (con su tarjeta para redes) y p/index.json, que dice
   qué hay. Si no existe (nadie lo ha generado), la web sigue como siempre. */
const siteBase = () => location.href.split('#')[0].split('?')[0].replace(/[^/]*$/, '');
async function loadStatic() {
  if (preview) return;
  const key = 'mado-static:' + Mado.siteKey(location.href), adv = cfg.advanced, c = Mado.cache.get(key, adv);
  const get = () => fetch(siteBase() + 'p/index.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  const apply = j => {
    state.static = j && typeof j === 'object' ? j : {};
    const on = state.static.feed && cfg.feed.enabled !== false;
    let l = document.querySelector('link[data-mado-rss]');
    if (on && !l) {
      l = document.createElement('link');
      l.rel = 'alternate'; l.type = 'application/rss+xml'; l.href = siteBase() + 'feed.xml'; l.setAttribute('data-mado-rss', '');
      document.head.appendChild(l);
    } else if (!on && l) l.remove();
    if (l) l.title = state.siteTitle || 'RSS';
    renderBrand();
  };
  if (c) { apply(c.data); if (c.fresh) return; }
  const j = await get(); Mado.cache.set(key, j, adv);
  if (!c || JSON.stringify(j) !== JSON.stringify(c.data)) apply(j);
}
// Enlace para compartir: la página del artículo con su tarjeta si existe; si no, la dirección de la web.
const shareUrl = p => {
  const slug = p && p.isArticle && state.static && state.static.posts && state.static.posts[p.d];
  return slug ? siteBase() + 'p/' + slug + '/' : location.href;
};

/* ---------- Pantalla inicial si no hay npub ---------- */
function renderSetup(msg) {
  document.body.innerHTML = `<div class="mado-wrap mado-setup">
    <h1 class="mado-title">${T.setupTitle}</h1>
    <p class="mado-desc">${msg ? Mado.esc(msg) : T.setupText}</p>
    <p><a class="mado-btn" href="${Mado.url('admin.html')}">${T.setupAdmin}</a></p>
    <form id="mado-try"><label class="mado-desc">${T.tryNpub}</label>
      <div class="mado-row"><input id="mado-try-npub" placeholder="npub1…" autocomplete="off" required><button class="mado-btn">${T.tryBtn}</button></div>
    </form></div>`;
  $('#mado-try').onsubmit = e => { e.preventDefault(); cfg.author.npub = $('#mado-try-npub').value.trim(); start(); };
}

/* ---------- Estructura ---------- */
function renderShell() {
  // El diseño coloca estas piezas; cada una lleva su id y debe aparecer una vez.
  const parts = {
    brand: `<div class="mado-brand"><a class="mado-av mado-av-h" id="mado-av" target="_blank" rel="noopener"><img id="mado-logo" alt=""></a>
      <a class="mado-brand-text" href="#/"><h1 class="mado-title" id="mado-title"></h1><p class="mado-desc" id="mado-desc"></p></a></div>`,
    tools: `<div class="mado-tools">${cfg.site.langSwitch ? `<select class="mado-btn mado-lang" id="mado-lang" aria-label="${T.language}">${Object.entries(Mado.LANGS()).map(([k, n]) => `<option value="${k}" title="${n}"${k === lang ? ' selected' : ''}>${k.toUpperCase()}</option>`).join('')}</select>` : ''}${cfg.site.modeToggle ? `<button class="mado-btn" id="mado-mode" title="${T.toggleMode}" aria-label="${T.toggleMode}">${Mado.modeIcons(16)}</button>` : ''}</div>`,
    nav: `<nav class="mado-nav" id="mado-nav"></nav>`,
    search: cfg.site.showSearch ? `<form class="mado-search" id="mado-search" role="search"><input type="search" placeholder="${T.searchPh}" aria-label="${T.search}"></form>` : '',
    aside: `<div class="mado-aside-tags" id="mado-aside-tags"></div>`,
    main: `<main id="mado-view"></main>`,
    footer: `<footer class="mado-footer" id="mado-footer"></footer>`
  };
  try { document.body.innerHTML = layout.shell(parts, ctx()); }
  catch { document.body.innerHTML = Mado.LAYOUT_DEFAULTS.shell(parts, ctx()); }
  if ($('#mado-mode')) $('#mado-mode').onclick = Mado.toggleMode;
  if ($('#mado-lang')) $('#mado-lang').onchange = e => setLang(e.target.value);
  if ($('#mado-search')) $('#mado-search').onsubmit = e => {
    e.preventDefault(); const q = e.target.querySelector('input').value.trim();
    location.hash = q ? '#/search/' + enc(q) : '#/';
  };
  renderBrand();
  renderAsideTags();
}

// Etiquetas más usadas, para los diseños que las muestran (p. ej. barra lateral).
function renderAsideTags() {
  const box = $('#mado-aside-tags'); if (!box) return;
  const counts = {};
  state.posts.forEach(p => p.tags.forEach(t => { counts[t] = (counts[t] || 0) + 1; }));
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 15);
  box.innerHTML = top.length ? `<h3 class="mado-aside-h">${T.tags}</h3><div class="mado-tagcloud">${top.map(([t, n]) => `<a class="mado-tag" href="${tagHref(t)}">#${Mado.esc(t)} <span>${n}</span></a>`).join('')}</div>` : '';
}

// Cambia de idioma sin recargar y deja ?lang= en la URL para poder compartirla.
function setLang(l) {
  try { const u = new URL(location.href); u.searchParams.set('lang', l); history.replaceState(null, '', u); } catch {}
  lang = l; T = Mado.t(l); document.documentElement.lang = l;
  renderShell(); route();
}

function renderBrand() {
  const p = cfg.site.useProfile ? (state.profile || {}) : {};
  const title = cfg.site.title || p.display_name || p.name || 'Blog';
  const desc = cfg.site.description || (p.about ? p.about.split('\n')[0].slice(0, 160) : '');
  // Avatar: logo configurado > foto del perfil > avatar por defecto (Nostrich) > avestruz.
  const fallback = cfg.site.fallbackAvatar || Mado.DEFAULT_AVATAR;
  const logo = cfg.site.logo || p.picture || fallback;
  $('#mado-title').textContent = title;
  $('#mado-desc').textContent = desc;
  // Halo del avatar: verde = verificada, rojo = no verificada, sin halo = comprobando o en local.
  // Enlaza al perfil en njump, donde se comprueba de forma independiente.
  const npub = Mado.hexToNpub(pk), v = state.verify, njump = `https://njump.me/${npub}`;
  const st = !v || v.local ? '' : v.verified ? 'is-ok' : 'is-no';
  const tip = st === 'is-ok' ? `${T.verified} (${{ nip05: T.vNip05(v.detail), website: T.vWebsite, nip78: T.vNip78 }[v.method]}) · ${T.checkOutside}`
    : st === 'is-no' ? T.unverified : T.pending;
  const halo = `mado-halo ${st}`;
  const av = $('#mado-av');
  av.className = `mado-av mado-av-h ${halo}`; av.href = njump; av.title = tip; av.setAttribute('aria-label', tip);
  const img = $('#mado-logo');
  Mado.avatarFallback(img, fallback);
  if (img.getAttribute('src') !== logo) img.src = logo;
  const name = Mado.esc((state.profile || {}).name || npub.slice(0, 16) + '…');
  const how = st === 'is-ok' ? { nip05: T.vNip05(v.detail), website: T.vWebsite, nip78: T.vNip78 }[v.method] : '';
  const status = st ? `<span class="mado-vstate ${st}">${st === 'is-ok' ? `<b>✓</b> ${T.footOk} · ${Mado.esc(how)}` : `<b>✕</b> ${T.footNo}`}</span> · ` : '';
  $('#mado-footer').innerHTML = (cfg.site.footer ? `<p>${Mado.esc(cfg.site.footer)}</p>` : '') +
    `<p class="mado-footer-author">${T.by} <a class="mado-av mado-av-f ${halo}" href="${njump}" target="_blank" rel="noopener" title="${Mado.esc(tip)}" aria-label="${Mado.esc(tip)}"><img id="mado-flogo" src="${Mado.esc(logo)}" alt=""></a><a href="${njump}" target="_blank" rel="noopener">${name}</a></p>` +
    // Estado de la verificación y mención al proyecto original.
    (status ? `<p class="mado-credit">${status.replace(/ · $/, '')}</p>` : '') +
    // Aviso de la caché del navegador (MAD-002/007), solo si se guarda algo.
    ((+cfg.advanced.cacheDays || 0) > 0 ? `<p class="mado-credit mado-cachenote">${T.footCache}</p>` : '') +
    `<p class="mado-credit">${state.static && state.static.feed && cfg.feed.enabled !== false ? `<a class="mado-rss" href="${siteBase()}feed.xml" title="RSS" aria-label="RSS"><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="3" cy="13" r="2" fill="currentColor"/><path d="M1 7a8 8 0 0 1 8 8M1 2a13 13 0 0 1 13 13" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg> RSS</a> · ` : ''}${T.madeWith} <a href="${Mado.PROJECT.url}" target="_blank" rel="noopener">${Mado.PROJECT.name}</a> <a class="mado-ver" href="${Mado.PROJECT.url}/releases" target="_blank" rel="noopener" title="${Mado.PROJECT.name} ${Mado.PROJECT.version}">v${Mado.PROJECT.version}</a> · <a href="${Mado.PROJECT.url}/blob/main/LICENSE" target="_blank" rel="noopener">${T.license}</a></p>`;
  Mado.avatarFallback($('#mado-flogo'), fallback);
  state.siteTitle = title;
  renderNav();
}

function renderNav() {
  const nav = $('#mado-nav'); if (!nav) return;
  const cur = location.hash || '#/';
  const links = [[T.home, '#/']];
  cfg.nav.sections.forEach(s => s.tag && links.push([s.label || '#' + s.tag, '#/tag/' + enc(Mado.normTag(s.tag))]));
  if (cfg.nav.showAbout && state.profile && state.profile.about) links.push([T.about, '#/about']);
  nav.innerHTML = links.map(([l, h]) => `<a href="${h}"${(h === '#/' ? cur === '#/' || cur === '#' || /^#\/page\//.test(cur) : cur.startsWith(h)) ? ' class="active"' : ''}>${Mado.esc(l)}</a>`).join('') +
    cfg.nav.links.filter(l => l.url).map(l => `<a href="${Mado.esc(l.url)}" target="_blank" rel="noopener">${Mado.esc(l.label || l.url)} ↗</a>`).join('');
}

/* ---------- Datos ---------- */
async function loadData() {
  const kinds = [...new Set([...cfg.content.kinds, 5])];
  const key = `mado-cache:${pk}:${cfg.content.kinds.join(',')}:${cfg.content.maxPosts}`, pkey = `mado-profile:${pk}`;
  // Lo guardado sale al instante; si ya no es reciente, se actualiza desde los relays.
  const adv = cfg.advanced, cache = Mado.cache.get(key, adv), pcache = Mado.cache.get(pkey, adv);
  if (pcache) { state.profile = pcache.data; renderBrand(); }
  if (cache) ingest(cache.data);
  if (cache && pcache && cache.fresh && pcache.fresh) return runVerify();
  try {
    const [events, meta] = await Promise.all([
      Mado.fetchMany(cfg.relays, { authors: [pk], kinds }, cfg.content.maxPosts, cfg.advanced.timeoutMs),
      Mado.query(cfg.relays, { authors: [pk], kinds: [0], limit: 2 }, { timeout: cfg.advanced.timeoutMs })
    ]);
    const m = meta.filter(e => e.pubkey === pk).sort((a, b) => b.created_at - a.created_at)[0];
    if (m) { try { state.profile = JSON.parse(m.content); Mado.cache.set(pkey, state.profile, adv); } catch {} }
    const own = events.filter(e => e.pubkey === pk);
    if (own.length || !cache) { Mado.cache.set(key, own, adv); ingest(own); }
  } catch (e) {
    if (!cache) { state.error = e.message || 'error'; state.ready = true; route(); }
  }
  renderBrand();
  runVerify();
}

/* ---------- Verificación de la web ---------- */
async function runVerify() {
  // Solo en las demos empaquetadas se puede forzar el estado para ver el aspecto.
  if (window.MADO_BUNDLE && typeof window.MADO_FORCE_VERIFY === 'boolean') {
    state.verify = window.MADO_FORCE_VERIFY ? { verified: true, method: 'nip05', detail: '_@ejemplo.github.io' } : { verified: false };
    return renderBrand();
  }
  if (Mado.isLocal() || preview) { state.verify = { verified: false, local: true }; return renderBrand(); }
  const here = Mado.normUrl(location.href), key = `mado-verify:${pk}:${here}`;
  const c = Mado.cache.get(key, cfg.advanced);
  if (c) { state.verify = c.data; renderBrand(); }
  if (!c || !c.fresh) {
    state.verify = await Mado.checkOwnership({ pk, profile: state.profile, signedUrl: Mado.signedSiteUrl, here, host: location.hostname });
    Mado.cache.set(key, state.verify, cfg.advanced);
  }
  renderBrand();
}

function ingest(events) {
  const posts = processEvents(events);
  const sig = posts.map(p => p.id).join();
  state.ready = true;
  if (sig === state.sig) return;
  state.posts = posts; state.sig = sig;
  // Nombres de las menciones de los resúmenes (MAD-018): se piden por detrás y salen en la siguiente vista.
  setTimeout(() => { const keys = [...new Set(posts.flatMap(p => Mado.mentionKeys(p.content + " " + (p.summary || ""))))]; if (keys.length) Mado.fillMentions(null, mentionOpts(keys)); });
  renderAsideTags();
  route();
}

function processEvents(events) {
  const deleted = Mado.deletions(events);
  const map = new Map();
  for (const e of events) {
    if (e.kind === 5 || !cfg.content.kinds.includes(e.kind) || deleted.has(e)) continue;
    const repl = e.kind >= 30000 && e.kind < 40000;
    const key = repl ? `${e.kind}:${e.pubkey}:${Mado.tag(e, 'd') || ''}` : e.id;
    const prev = map.get(key);
    if (!prev || e.created_at > prev.created_at) map.set(key, e);
  }
  const c = cfg.content, inc = c.includeTags.map(Mado.normTag).filter(Boolean), exc = c.excludeTags.map(Mado.normTag).filter(Boolean);
  return [...map.values()].map(toPost).filter(p => {
    if (c.hideReplies && p.isReply) return false;
    if (exc.some(t => p.tags.includes(t))) return false;
    if (inc.length) return c.tagMode === 'all' ? inc.every(t => p.tags.includes(t)) : inc.some(t => p.tags.includes(t));
    return true;
  }).sort((a, b) => cfg.site.order === 'asc' ? a.date - b.date : b.date - a.date);
}

function toPost(e) {
  const isArticle = e.kind === 30023, d = Mado.tag(e, 'd');
  // Los hashtags se comparan en minúsculas: los relays distinguen mayúsculas.
  const tags = [...new Set(e.tags.filter(t => t[0] === 't' && t[1]).map(t => Mado.normTag(t[1])))];
  if (!isArticle) for (const m of (e.content || '').matchAll(/(?:^|\s)#([\p{L}\p{N}_]+)/gu)) { const t = Mado.normTag(m[1]); if (!tags.includes(t)) tags.push(t); }
  return {
    id: e.id, kind: e.kind, isArticle, slug: isArticle && d ? d : e.id, d,
    title: isArticle ? (Mado.tag(e, 'title') || T.untitled) : '',
    summary: Mado.tag(e, 'summary') || '', image: Mado.tag(e, 'image') || '',
    content: e.content || '', date: +Mado.tag(e, 'published_at') || e.created_at, tags,
    isReply: e.kind === 1 && e.tags.some(t => t[0] === 'e' && t[3] !== 'mention'),
    pubkey: e.pubkey, media: Mado.imeta(e)
  };
}

/* ---------- Rutas ---------- */
function route() {
  // Una dirección con un % suelto no se puede decodificar: se usa tal cual (MAD-014).
  const dec = x => { try { return decodeURIComponent(x); } catch { return x; } };
  const parts = (location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean).map(dec);
  renderNav();
  const s = $('#mado-search input'); if (s && parts[0] !== 'search') s.value = '';
  switch (parts[0]) {
    case 'post': return viewPost(parts.slice(1).join('/'));
    case 'tag': return viewList({ tags: [...new Set(String(parts[1] || '').split(',').map(Mado.normTag).filter(Boolean))], page: pageOf(parts, 2) });
    case 'tags': location.replace('#/'); return; // la página de etiquetas ya no existe
    case 'search': {
      // #/search/<consulta>/page/N: la consulta es lo de en medio (puede llevar /).
      const rest = parts.slice(1), pg = rest.length >= 2 && rest[rest.length - 2] === 'page' && /^\d+$/.test(rest[rest.length - 1]);
      const q = (pg ? rest.slice(0, -2) : rest).join('/');
      if (s) s.value = q;
      return viewList({ q, page: pg ? Math.max(1, +rest[rest.length - 1]) : 1 });
    }
    case 'about': return viewAbout();
    case 'preview-post': if (preview) return viewPreviewPost(); break;
    default: return viewList({ page: pageOf(parts, 0) });
  }
}
const pageOf = (parts, i) => parts[i] === 'page' ? Math.max(1, +parts[i + 1] || 1) : 1;
const tagHref = t => '#/tag/' + enc(Mado.normTag(t));
const postHref = p => '#/post/' + enc(p.slug);
const view = html => { $('#mado-view').innerHTML = html; };
const status = msg => view(`<p class="mado-status">${msg}</p>`);
const setTitle = t => { document.title = t ? `${t} · ${state.siteTitle}` : state.siteTitle; };

function notReady() {
  if (!state.ready) { status(T.loading); return true; }
  if (state.error && !state.posts.length) { status(`${T.error}.`); return true; }
  return false;
}

function viewList({ tags = [], q, page }) {
  if (notReady()) return;
  let list = state.posts, heading = '', base = '';
  const tag = tags.length ? tags.join(',') : '';
  if (tags.length) {
    // Varias etiquetas (a,b): según el filtro, alguna o todas.
    const all = cfg.filters.multiMode === 'all';
    list = list.filter(p => all ? tags.every(t => p.tags.includes(t)) : tags.some(t => p.tags.includes(t)));
    heading = tags.map(t => '#' + t).join(all ? ' + ' : ' · '); base = '#/tag/' + tags.map(enc).join(','); setTitle(heading);
  }
  else if (q) {
    const s = q.toLowerCase();
    list = list.filter(p => (p.title + ' ' + p.summary + ' ' + p.content).toLowerCase().includes(s));
    heading = T.results(list.length, q); base = '#/search/' + enc(q); setTitle(q);
  } else {
    const pins = layout.options.pinFirst ? cfg.content.pinned.map(String) : [];
    if (pins.length) {
      const pinned = pins.map(id => list.find(p => p.slug === id || p.id === id)).filter(Boolean);
      list = [...pinned.map(p => ({ ...p, pinned: true })), ...list.filter(p => !pinned.includes(p))];
    }
    setTitle('');
  }
  const per = Math.max(1, +cfg.site.perPage || 10), pages = Math.max(1, Math.ceil(list.length / per));
  page = Math.min(page, pages);
  const items = list.slice((page - 1) * per, page * per);
  const bar = tagBar(tags, !!q);
  view(bar + (heading && !bar ? `<h2 class="mado-heading">${Mado.esc(heading)}</h2>` : q && heading ? `<h2 class="mado-heading">${Mado.esc(heading)}</h2>` : '') +
    (items.length ? renderList(items, { page, pages, home: !tag && !q }) : `<p class="mado-status">${T.empty}</p>`) +
    pager(page, pages, base));
  if (items.length) loadIx(items, false);
  bindTagSearch();
}

/* ---------- Lectura: barra de progreso e índice (h2/h3) ---------- */
function setupReading(p) {
  const post = document.querySelector('.mado-post'); if (!post || !p.isArticle) return;
  post.insertAdjacentHTML('beforebegin', '<div class="mado-progress" id="mado-progress" aria-hidden="true"></div>');
  const heads = [...post.querySelectorAll('.mado-body h2, .mado-body h3')];
  heads.forEach((h, i) => { if (!h.id) h.id = 'h-' + (i + 1) + '-' + Mado.normTag(h.textContent).slice(0, 40); });
  if (heads.length >= 2) {
    post.classList.add('has-toc');
    post.insertAdjacentHTML('afterbegin', `<nav class="mado-toc" aria-label="${T.bToc}"><p class="mado-toc-h">${T.bToc}</p>${heads.map(h =>
      `<a href="${Mado.esc(location.hash)}" data-to="${h.id}"${h.tagName === 'H3' ? ' class="is-sub"' : ''}>${Mado.esc(h.textContent)}</a>`).join('')}</nav>`);
    post.querySelectorAll('.mado-toc a').forEach(a => a.onclick = e => { e.preventDefault(); const t = document.getElementById(a.dataset.to); if (t) t.scrollIntoView({ block: 'start' }); });
  }
  onReadScroll();
}
function onReadScroll() {
  const bar = document.getElementById('mado-progress'); if (!bar) return;
  const post = document.querySelector('.mado-post'), r = post.getBoundingClientRect();
  const total = Math.max(1, r.height - innerHeight * .6);
  bar.style.transform = `scaleX(${Math.min(1, Math.max(0, -r.top / total))})`;
  const links = [...document.querySelectorAll('.mado-toc a')]; if (!links.length) return;
  let on = links[0];
  for (const a of links) { const h = document.getElementById(a.dataset.to); if (h && h.getBoundingClientRect().top < 140) on = a; }
  links.forEach(a => a.classList.toggle('is-on', a === on));
}
addEventListener('scroll', () => requestAnimationFrame(onReadScroll), { passive: true });

/* ---------- Filtro de etiquetas ---------- */
function tagCounts() {
  const c = {}; state.posts.forEach(p => p.tags.forEach(t => { c[t] = (c[t] || 0) + 1; })); return c;
}
// Etiquetas de la barra: propias, las de includeTags (si hay más de una) o las más usadas.
function barTags() {
  const f = cfg.filters, counts = tagCounts(), max = Math.max(1, +f.max || 12);
  let list = f.source === 'custom' ? f.tags.map(Mado.normTag).filter(Boolean) : [];
  if (!list.length) { const inc = cfg.content.includeTags.map(Mado.normTag).filter(Boolean); if (f.source !== 'custom' && inc.length > 1) list = inc; }
  if (!list.length) list = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(e => e[0]);
  return [...new Set(list)].filter(t => counts[t]).slice(0, max).map(t => [t, counts[t]]);
}
function tagBar(active, isSearch) {
  const f = cfg.filters;
  if (!f.tagBar || isSearch) return '';
  const tags = barTags(); if (!tags.length) return '';
  const set = new Set(active);
  const href = t => {
    if (!f.multi) return set.has(t) && set.size === 1 ? '#/' : tagHref(t);
    const next = new Set(set); next.has(t) ? next.delete(t) : next.add(t);
    return next.size ? '#/tag/' + [...next].map(enc).join(',') : '#/';
  };
  const chips = tags.map(([t, n]) => `<a class="mado-tag mado-chip${set.has(t) ? ' is-on' : ''}" href="${href(t)}" data-tag="${Mado.esc(t)}"${set.has(t) ? ' aria-current="true"' : ''}>#${Mado.esc(t)}${f.showCounts ? ` <span>${n}</span>` : ''}</a>`).join('');
  const all = `<a class="mado-tag mado-chip mado-chip-all${set.size ? '' : ' is-on'}" href="#/">${T.allTags}</a>`;
  const search = f.tagSearch ? `<input type="search" class="mado-tagsearch" placeholder="${T.tagSearchPh}" aria-label="${T.tagSearchPh}">` : '';
  const mode = f.multi && set.size > 1 ? `<span class="mado-chip-mode">${f.multiMode === 'all' ? T.tagModeAll : T.tagModeAny}</span>` : '';
  return `<div class="mado-tagbar" role="navigation" aria-label="${T.tags}">${search}<div class="mado-chips">${all}${chips}</div>${mode}</div>`;
}
// Escribir filtra las etiquetas visibles; Intro abre la primera que coincida.
function bindTagSearch() {
  const input = document.querySelector('.mado-tagsearch'); if (!input) return;
  const chips = [...document.querySelectorAll('.mado-chips [data-tag]')];
  input.oninput = () => { const q = Mado.normTag(input.value); chips.forEach(c => { c.hidden = !!q && !c.dataset.tag.includes(q); }); };
  input.onkeydown = e => { if (e.key !== 'Enter') return; e.preventDefault(); const c = chips.find(x => !x.hidden); if (c) location.hash = c.getAttribute('href'); };
}

// Lo que recibe un diseño para pintar: piezas ya hechas y utilidades.
function ctx(extra = {}) {
  return {
    lang, T, cfg, esc: Mado.esc, href: postHref, tagHref,
    item: p => (layout.item || itemHtml)(p, ctx(extra)), defaultItem: itemHtml,
    meta: metaHtml, tags: tagsHtml, excerpt, ix: p => ixSlot(p, false),
    date: p => Mado.fmtDate(p.date, cfg.site.dateFormat, lang), month: p => Mado.fmtMonth(p.date, lang),
    cover: p => p.image ? `<a class="mado-cover-link" href="${postHref(p)}" tabindex="-1"><img class="mado-cover" src="${Mado.esc(p.image)}" alt="" loading="lazy"></a>` : '',
    // Para diseños más visuales: perfil, etiquetas más usadas, notas recientes y portadas generadas.
    profile: () => state.profile || {}, npub: () => Mado.hexToNpub(pk), title: () => state.siteTitle || '',
    topTags: (n = 8) => Object.entries(tagCounts()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n),
    notes: (n = 3) => state.posts.filter(p => !p.isArticle && !p.isReply).slice(0, n),
    gradient: genGradient,
    all: () => state.posts.filter(p => !(cfg.content.hideReplies && p.isReply)),
    readMin: p => p.isArticle ? Mado.readingTime(p.content) : 0,
    ...extra
  };
}
// Degradado estable para cada publicación sin imagen (mismo id, mismos colores).
function genGradient(p) {
  let h = 0; for (const c of String(p.id || p.slug || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const a = h % 360, b = (a + 40 + (h >> 9) % 80) % 360, ang = 100 + (h >> 4) % 80;
  return `linear-gradient(${ang}deg, hsl(${a} 72% 58%), hsl(${b} 68% 40%))`;
}
function renderList(items, extra) {
  try { return layout.list(items, ctx(extra)); }
  catch (e) { console.error('Mado layout:', e); return Mado.LAYOUT_DEFAULTS.list(items, { item: itemHtml }); }
}

function metaHtml(p) {
  const bits = [];
  if (p.pinned) bits.push(`<span class="mado-pin">${T.pinned}</span>`);
  bits.push(`<time datetime="${new Date(p.date * 1000).toISOString()}">${Mado.fmtDate(p.date, cfg.site.dateFormat, lang)}</time>`);
  if (p.isArticle && cfg.site.showReadingTime) bits.push(`<span>${T.minRead(Mado.readingTime(p.content))}</span>`);
  return `<div class="mado-meta">${bits.join('')}</div>`;
}
// En las notas, las etiquetas que ya salen como #hashtag en el texto no se repiten como chip (MAD-017).
const tagsHtml = p => {
  if (!cfg.site.showTags || !p.tags.length) return '';
  const inText = p.isArticle ? new Set() : new Set([...String(p.content || '').matchAll(/(?:^|\s)#([\p{L}\p{N}_]+)/gu)].map(m => Mado.normTag(m[1])));
  const list = p.tags.filter(t => !inText.has(Mado.normTag(t)));
  return list.length ? `<div class="mado-tags">${list.map(t => `<a class="mado-tag" href="${tagHref(t)}">#${Mado.esc(t)}</a>`).join('')}</div>` : '';
};
function excerpt(p) {
  if (p.summary) return Mado.mentionText(p.summary);
  const s = Mado.stripMd(p.content), n = +cfg.site.excerptLength || 220;
  return s.length > n ? s.slice(0, n).replace(/\s\S*$/, '') + '…' : s;
}

function itemHtml(p) {
  if (!p.isArticle) {
    return `<article class="mado-item mado-note${p.pinned ? ' is-pinned' : ''}"><a class="mado-note-link" href="${postHref(p)}">${metaHtml(p)}</a>
      <div class="mado-text">${Mado.linkify(p.content, tagHref, p.media)}</div>${tagsHtml(p)}${ixSlot(p, false)}</article>`;
  }
  const url = postHref(p);
  return `<article class="mado-item${p.pinned ? ' is-pinned' : ''}${p.image ? ' has-cover' : ''}">
    ${ctx().cover(p)}
    <div class="mado-item-body">
      <h2><a href="${url}">${Mado.esc(p.title)}</a></h2>
      ${metaHtml(p)}
      <p class="mado-excerpt">${Mado.esc(excerpt(p))}</p>
      ${tagsHtml(p)}${ixSlot(p, false)}
    </div></article>`;
}

function pager(page, pages, base) {
  if (pages <= 1) return '';
  const href = n => n === 1 ? (base || '#/') : `${base || '#'}/page/${n}`;
  const asc = cfg.site.order === 'asc';
  return `<nav class="mado-pager">
    <span>${page > 1 ? `<a href="${href(page - 1)}">${asc ? T.prevAsc : T.prev}</a>` : ''}</span>
    <span class="mado-pager-info">${T.page(page, pages)}</span>
    <span>${page < pages ? `<a href="${href(page + 1)}">${asc ? T.nextAsc : T.next}</a>` : ''}</span></nav>`;
}

// Vista previa de un artículo que se está escribiendo en el admin (solo con ?preview, sin publicar).
function viewPreviewPost() {
  const ev = Mado.store.get('mado-post-preview');
  if (!ev) return status(T.notFound);
  return viewPost(null, toPost({ id: 'preview', pubkey: pk, sig: '', created_at: Math.floor(Date.now() / 1000), ...ev }));
}
async function viewPost(slug, given) {
  let p = given || state.posts.find(x => x.slug === slug || x.id === slug);
  if (!p) {
    if (!state.ready) return status(T.loading);
    status(T.loading);
    // Puede estar fuera del límite o de los filtros: se pide directamente (solo del autor).
    const f = /^[0-9a-f]{64}$/.test(slug) ? { ids: [slug], authors: [pk] } : { authors: [pk], kinds: [30023], '#d': [slug] };
    const ev = (await Mado.query(cfg.relays, f, { timeout: cfg.advanced.timeoutMs })).filter(e => e.pubkey === pk).sort((a, b) => b.created_at - a.created_at)[0];
    let here = location.hash.replace(/^#\/post\//, ''); try { here = decodeURIComponent(here); } catch {}
    if (here !== slug) return;
    if (!ev) return status(T.notFound);
    p = toPost(ev);
  }
  const nostrId = p.isArticle && p.d ? Mado.naddr(p.kind, p.pubkey, p.d) : Mado.nevent(p.id, p.pubkey);
  setTitle(p.title || Mado.stripMd(p.content).slice(0, 60));
  view(`<article class="mado-post${p.isArticle ? '' : ' mado-post-note'}">
    ${p.isArticle ? `<h1>${Mado.esc(p.title)}</h1>` : ''}
    ${metaHtml(p)}
    ${p.image ? `<img class="mado-cover mado-post-cover" src="${Mado.esc(p.image)}" alt="">` : p.isArticle ? `<div class="mado-post-gen" style="background:${genGradient(p)}" aria-hidden="true"></div>` : ''}
    ${p.isArticle && p.summary ? `<p class="mado-lead">${Mado.esc(p.summary)}</p>` : ''}
    <div class="mado-body">${p.isArticle ? Mado.md(p.content, p.media) : `<div class="mado-text">${Mado.linkify(p.content, tagHref, p.media)}</div>`}</div>
    ${tagsHtml(p)}
    ${given ? '' : ixSlot(p, true)}
    <div class="mado-actions">
      <a href="#/" data-back>${T.back}</a>
      <a href="https://njump.me/${nostrId}" target="_blank" rel="noopener">${T.openNostr}</a>
      <button class="mado-btn" id="mado-copy">${T.copy}</button>
    </div>
    ${ixOn().replyList && !given ? `<details class="mado-replies" id="mado-replies" data-for="${p.id}"><summary class="mado-replies-h">${T.ixReplies}</summary><div class="mado-replies-body"><p class="mado-status">${T.loading}</p></div></details>` : ''}
    </article>`);
  setupReading(p);
  if (given) return;
  cur = { p, nostrId, replies: null, target: null };
  loadIx([p], true, nostrId);
  if (pendingOp && pendingOp.hash === location.hash) { const op = pendingOp; pendingOp = null; loadVisitor().then(() => Mado.Visitor.resume(op, p)); }
  $('#mado-copy').onclick = async e => {
    try { await navigator.clipboard.writeText(shareUrl(p)); e.target.textContent = T.copied; } catch {}
  };
}

/* ---------- Interacciones ---------- */
const ixMem = {};
// Perfiles de quienes comentan: en memoria y guardados en el navegador (los 300 más recientes).
const profMem = (() => { const c = Mado.cache.get('mado-profiles', cfg.advanced); return c ? c.data : {}; })();
function saveProfiles() {
  const keys = Object.keys(profMem);
  if (keys.length > 300) keys.sort((a, b) => (profMem[a]._t || 0) - (profMem[b]._t || 0)).slice(0, keys.length - 300).forEach(k => delete profMem[k]);
  Mado.cache.set('mado-profiles', profMem, cfg.advanced);
}
// Menciones (MAD-018): usan los mismos perfiles. Cuando aparecen en la página, se piden de una vez
// los nombres que falten y solo se cambia el texto de cada enlace.
Mado.profiles = profMem;
const mentionOpts = keys => ({ relays: cfg.relays, timeout: Math.min(cfg.advanced.timeoutMs || 7000, 5000), save: saveProfiles, keys });
let mentionT;
new MutationObserver(list => {
  if (!list.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches('a.mado-mention') || n.querySelector('a.mado-mention'))))) return;
  clearTimeout(mentionT); mentionT = setTimeout(() => Mado.fillMentions(document, mentionOpts()), 20);
}).observe(document.body, { childList: true, subtree: true });
const ixOn = () => cfg.interactions || {};
const ixAny = () => { const o = ixOn(); return o.reactions || o.replies || o.zaps || o.quotes || o.reposts; };
// Módulo para interactuar (entrar, reaccionar, comentar, zaps): se carga al usarlo.
async function loadVisitor() {
  if (!Mado.Visitor) await Mado.loadScript(Mado.url('assets/js/visitor.js'));
  if (!Mado.Visitor) return false;
  Mado.Visitor.setup({ cfg, T, lang, author: () => state.profile, published: onPublished, viewerChanged });
  return Mado.Visitor.ready();
}
const viewerPk = () => (Mado.store.get('mado-session') || {}).pubkey || '';
// Tras publicar: se actualiza al momento lo que se ve (sin esperar a los relays).
function onPublished(type, p, data) {
  const c = ixMem[p.id] || { data: { reactions: 0, emojis: {}, replies: 0, zaps: 0, sats: 0, quotes: 0, reposts: 0 } }, s = c.data;
  if (type === 'react') { s.reactions++; s.mine = true; s.emojis['♥'] = (s.emojis['♥'] || 0) + 1; }
  if (type === 'zap') { s.zaps++; s.sats += data.sats || 0; }
  if (type === 'comment') {
    s.replies++;
    if (cur && cur.p.id === p.id) { cur.target = null; cur.replies = [...(cur.replies || []), data]; renderReplies(p, cur.replies, cur.nostrId, true); }
  }
  ixMem[p.id] = { ts: Date.now(), data: s, fresh: true }; Mado.cache.set('mado-ix:' + p.id, s, cfg.advanced);
  paintIx(p, s, true);
}
function viewerChanged() {
  renderBrand(); // enlace al visor en el pie
  if (cur && cur.replies) renderReplies(cur.p, cur.replies, cur.nostrId, true);
}
// Hueco donde se pintan los contadores; se rellena cuando llegan los datos.
function ixSlot(p, full) {
  if (!ixAny() || (!full && !ixOn().inList)) return '';
  return `<div class="mado-ix" data-ix="${p.id}" hidden></div>`;
}
const ICON = {
  reactions: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  replies: '<path d="M5 5h14v10H9l-4 4z"/>',
  reposts: '<path d="M7 7h10l-3-3M17 17H7l3 3M17 7v5M7 17v-5"/>',
  quotes: '<path d="M6 17c2-1 3-3 3-6V7H5v4h4M15 17c2-1 3-3 3-6V7h-4v4h4"/>',
  zaps: '<path d="M13 3 6 13h5l-1 8 7-10h-5z"/>'
};
const icon = k => `<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;
const coordOf = p => p.isArticle && p.d ? `${p.kind}:${p.pubkey}:${p.d}` : '';

function ixBar(p, s, full) {
  const o = ixOn(), n = v => Mado.fmtCount(v, lang), out = [];
  const add = (k, v, label, text) => { if (o[k] && v > 0) out.push(`<span class="mado-ix-i mado-ix-${k}" title="${Mado.esc(label)}" aria-label="${Mado.esc(label)}">${icon(k)}<span>${text}</span></span>`); };
  // En la página de la publicación, reacciones y zaps son botones (para quien entre con su firmante).
  const act = (k, a, v, label, text) => out.push(`<button type="button" class="mado-ix-i mado-ix-btn mado-ix-${k}${k === 'reactions' && s.mine ? ' is-mine' : ''}" data-act="${a}" title="${Mado.esc(label)}" aria-label="${Mado.esc(label)}">${icon(k)}${v > 0 ? `<span>${text}</span>` : ''}</button>`);
  const emo = Object.entries(s.emojis || {}).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([e, c]) => `${e} ${c}`).join('  ');
  if (full && o.reactions) act('reactions', 'react', s.reactions, (s.reactions ? T.ixReactionsN(s.reactions) + (emo ? ` · ${emo}` : '') + ' · ' : '') + T.vLike, n(s.reactions));
  else add('reactions', s.reactions, T.ixReactionsN(s.reactions) + (emo ? ` · ${emo}` : ''), n(s.reactions));
  if (o.replies && s.replies > 0) {
    const label = Mado.esc(T.ixRepliesN(s.replies));
    out.push(full ? `<a class="mado-ix-i mado-ix-replies" href="#mado-replies" data-ix-go title="${label}" aria-label="${label}">${icon('replies')}<span>${n(s.replies)}</span></a>`
      : `<a class="mado-ix-i mado-ix-replies" href="${postHref(p)}" title="${label}" aria-label="${label}">${icon('replies')}<span>${n(s.replies)}</span></a>`);
  }
  add('reposts', s.reposts, T.ixRepostsN(s.reposts), n(s.reposts));
  add('quotes', s.quotes, T.ixQuotesN(s.quotes), n(s.quotes));
  if (full && o.zaps) act('zaps', 'zap', s.zaps, (s.zaps ? T.ixZapsN(s.zaps, n(s.sats)) + ' · ' : '') + T.vZap, s.sats ? n(s.sats) : n(s.zaps));
  else add('zaps', s.zaps, T.ixZapsN(s.zaps, n(s.sats)), s.sats ? n(s.sats) : n(s.zaps));
  return out.join('');
}

function paintIx(p, s, full) {
  document.querySelectorAll(`.mado-ix[data-ix="${p.id}"]`).forEach(el => {
    const html = ixBar(p, s, full);
    el.innerHTML = html; el.hidden = !html;
  });
}

const summary = d => ({ reactions: d.reactions, emojis: d.emojis, replies: d.replies.length, zaps: d.zaps, sats: d.sats, quotes: d.quotes, reposts: d.reposts, mine: d.mine });

async function loadIx(posts, full, nostrId) {
  const o = ixOn();
  if (!ixAny() && !(full && o.replyList)) return;
  if (!full && !o.inList) return;
  const todo = [];
  for (const p of posts) {
    const c = ixMem[p.id] || Mado.cache.get('mado-ix:' + p.id, cfg.advanced);
    if (c) paintIx(p, c.data, full);
    if (full || !c || !c.fresh) todo.push(p);
  }
  if (!todo.length) return;
  let res;
  try {
    const zapSigner = o.zaps ? await Mado.zapSigner(state.profile) : '';
    res = await Mado.fetchInteractions(cfg.relays, todo.map(p => ({ id: p.id, coord: coordOf(p) })), { ...o, replyList: full && o.replyList, viewer: viewerPk(), zapSigner }, cfg.advanced.timeoutMs);
  }
  catch { return; }
  for (const p of todo) {
    const s = summary(res[p.id]);
    ixMem[p.id] = { ts: Date.now(), data: s, fresh: true }; Mado.cache.set('mado-ix:' + p.id, s, cfg.advanced);
    paintIx(p, s, full);
  }
  if (full && o.replyList) renderReplies(todo[0], res[todo[0].id].replies, nostrId);
}

async function renderReplies(p, replies, nostrId, keepOpen) {
  const box = document.getElementById('mado-replies');
  if (!box || box.dataset.for !== p.id) return;
  if (cur && cur.p.id === p.id) cur.replies = replies;
  const foot = composeHtml(p) + `<p class="mado-replies-foot"><a href="https://njump.me/${nostrId}" target="_blank" rel="noopener">${T.ixReplyOn}</a></p>`;
  if (keepOpen) box.open = true;
  // Plegable y plegado por defecto: el resumen muestra cuántas hay.
  box.querySelector('summary').innerHTML = `${T.ixReplies}${replies.length ? ` <span>${replies.length}</span>` : ''}`;
  const body = box.querySelector('.mado-replies-body');
  if (!replies.length) { body.innerHTML = `<p class="mado-status">${T.ixNoReplies}</p>` + foot; bindCompose(p); return; }
  // Perfiles de quienes responden (nombre y foto).
  const day = 864e5, want = [...new Set(replies.map(e => e.pubkey))].filter(k => !profMem[k] || Date.now() - (profMem[k]._t || 0) > day).slice(0, 150);
  if (want.length) {
    try {
      const metas = await Mado.query(cfg.relays, { kinds: [0], authors: want }, { timeout: cfg.advanced.timeoutMs });
      metas.sort((a, b) => a.created_at - b.created_at).forEach(m => {
        try { const j = JSON.parse(m.content); profMem[m.pubkey] = { name: j.name, display_name: j.display_name, picture: j.picture, _t: Date.now() }; } catch {}
      });
    } catch {}
    want.forEach(k => { if (!profMem[k]) profMem[k] = { _t: Date.now() }; });
    saveProfiles();
  }
  if (box.dataset.for !== p.id || !document.body.contains(box)) return;
  // Hilo: cada respuesta cuelga de su padre; si el padre no está, va al primer nivel.
  const ids = new Set(replies.map(e => e.id)), kids = {};
  replies.forEach(e => { const par = Mado.replyParent(e); const k = par && ids.has(par) && par !== e.id ? par : ''; (kids[k] = kids[k] || []).push(e); });
  const fallback = cfg.site.fallbackAvatar || Mado.DEFAULT_AVATAR;
  const one = (e, depth) => {
    const pr = profMem[e.pubkey] || {}, npub = Mado.hexToNpub(e.pubkey);
    const name = Mado.esc(pr.display_name || pr.name || npub.slice(0, 12) + '…');
    const pic = Mado.esc(pr.picture || fallback);
    const sub = (kids[e.id] || []).map(c => one(c, depth + 1)).join('');
    return `<div class="mado-reply${depth ? ' is-sub' : ''}">
      <div class="mado-reply-head"><a class="mado-reply-av" href="https://njump.me/${npub}" target="_blank" rel="noopener"><img src="${pic}" alt="" loading="lazy" data-fb></a>
        <a class="mado-reply-name" href="https://njump.me/${npub}" target="_blank" rel="noopener">${name}</a>
        <a class="mado-reply-date" href="https://njump.me/${Mado.nevent(e.id, e.pubkey)}" target="_blank" rel="noopener">${Mado.fmtDate(e.created_at, 'relative', lang)}</a></div>
      <div class="mado-text mado-reply-text">${Mado.linkify(e.content, tagHref, Mado.imeta(e))}</div>
      <button type="button" class="mado-reply-to" data-act="reply-to" data-id="${e.id}">${T.vReply}</button>
      ${sub ? `<div class="mado-reply-kids${depth >= 3 ? ' is-flat' : ''}">${sub}</div>` : ''}</div>`;
  };
  body.innerHTML = `<div class="mado-reply-list">${(kids[''] || []).map(e => one(e, 0)).join('')}</div>` + foot;
  box.querySelectorAll('img[data-fb]').forEach(i => Mado.avatarFallback(i, fallback));
  bindCompose(p);
}

/* ---------- Comentar desde la web ---------- */
// Sin sesión: un botón para entrar. Con sesión: el cuadro para escribir (y a quién se responde).
function composeHtml(p) {
  const me = viewerPk();
  if (!me) return `<div class="mado-compose"><button type="button" class="mado-btn" data-act="login">${T.vLoginToComment}</button></div>`;
  const pr = profMem[me] || {}, who = Mado.esc(pr.display_name || pr.name || Mado.hexToNpub(me).slice(0, 14) + '…');
  const t = cur && cur.target, tname = t ? Mado.esc((profMem[t.pubkey] || {}).display_name || (profMem[t.pubkey] || {}).name || Mado.hexToNpub(t.pubkey).slice(0, 12) + '…') : '';
  return `<form class="mado-compose" id="mado-compose">
    ${t ? `<p class="mado-compose-to">${T.vReplyingTo(tname)} <button type="button" class="mado-link" data-act="cancel-reply" aria-label="${T.vCancel}">✕</button></p>` : ''}
    <textarea name="text" rows="3" placeholder="${T.vCommentPh}" aria-label="${T.vCommentPh}"></textarea>
    <div class="mado-compose-row"><span class="mado-compose-as">${T.vAs(who)} · <button type="button" class="mado-link" data-act="logout">${T.vLogout}</button></span>
    <button type="submit" class="mado-btn mado-primary">${T.vSend}</button></div></form>`;
}
function bindCompose(p) {
  const f = $('#mado-compose'); if (!f) return;
  const me = viewerPk();
  if (me && !profMem[me]) {
    Mado.query(cfg.relays, { kinds: [0], authors: [me], limit: 1 }, { timeout: 4000 }).then(ev => {
      const m = ev.filter(e => e.pubkey === me).sort((a, b) => b.created_at - a.created_at)[0];
      try { const j = JSON.parse(m.content); profMem[me] = { name: j.name, display_name: j.display_name, picture: j.picture, _t: Date.now() }; saveProfiles(); const w = f.querySelector('.mado-compose-as'); if (w && w.firstChild) w.firstChild.textContent = T.vAs(j.display_name || j.name || '') + ' · '; } catch {}
    }).catch(() => {});
  }
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = f.querySelector('[type=submit]'), ta = f.querySelector('textarea');
    btn.disabled = true;
    await loadVisitor();
    const ok = await Mado.Visitor.comment(p, ta.value, cur && cur.target);
    btn.disabled = false;
    if (ok) ta.value = '';
  };
}
// Acciones con data-act (delegado, vale para todas las vistas).
async function onAct(e) {
  const el = e.target.closest && e.target.closest('[data-act]'); if (!el || !cur) return;
  const a = el.dataset.act, p = cur.p;
  e.preventDefault();
  if (a === 'reply-to') {
    cur.target = (cur.replies || []).find(r => r.id === el.dataset.id) || null;
    renderReplies(p, cur.replies || [], cur.nostrId, true);
    const ta = $('#mado-compose textarea'); if (ta) ta.focus(); else if (!viewerPk()) { await loadVisitor(); Mado.Visitor.login(); }
    return;
  }
  if (a === 'cancel-reply') { cur.target = null; return renderReplies(p, cur.replies || [], cur.nostrId, true); }
  if (!(await loadVisitor())) return;
  if (a === 'react') { if (ixMem[p.id] && ixMem[p.id].data.mine) return Mado.Visitor.toast(T.vAlready); el.disabled = true; await Mado.Visitor.react(p); el.disabled = false; }
  else if (a === 'zap') Mado.Visitor.zap(p);
  else if (a === 'login') Mado.Visitor.login();
  else if (a === 'logout') Mado.Visitor.logout();
}

function viewAbout() {
  const p = state.profile;
  if (!p) return status(state.ready ? T.notFound : T.loading);
  const npub = Mado.hexToNpub(pk);
  setTitle(T.about);
  view(`<section class="mado-about">
    <img class="mado-avatar" id="mado-about-av" src="${Mado.esc(p.picture || cfg.site.fallbackAvatar || Mado.DEFAULT_AVATAR)}" alt="">
    <h2 class="mado-about-name">${Mado.esc(p.display_name || p.name || '')}</h2>
    ${p.nip05 ? `<p class="mado-meta">${Mado.esc(p.nip05)}</p>` : ''}
    <div class="mado-text">${Mado.linkify(p.about || '', tagHref)}</div>
    <div class="mado-actions">
      ${p.website ? `<a href="${Mado.esc(p.website)}" target="_blank" rel="noopener">${Mado.esc(p.website.replace(/^https?:\/\//, ''))} ↗</a>` : ''}
      <a href="https://njump.me/${npub}" target="_blank" rel="noopener">${T.openNostr}</a>
    </div></section>
    ${cfg.nav.socialGraph ? `<section class="mado-graph" id="mado-graph"><h2 class="mado-graph-h">${T.graphTitle}</h2><p class="mado-graph-info mado-status">${T.loading}</p><div class="mado-graph-box"></div></section>` : ''}`);
  Mado.avatarFallback($('#mado-about-av'), cfg.site.fallbackAvatar || Mado.DEFAULT_AVATAR);
  if (cfg.nav.socialGraph) renderGraph(p);
}

/* ---------- Grafo social ---------- */
async function renderGraph(p) {
  const sec = $('#mado-graph'); if (!sec) return;
  const key = 'mado-graph2:' + pk + ':' + cfg.nav.graphMax, c = Mado.cache.get(key, cfg.advanced);
  let data = c && Date.now() - c.ts < Math.max(cfg.advanced.cacheMinutes, 30) * 60000 ? c.data : null;
  const [, fresh] = await Promise.all([
    window.MADO_BUNDLE || Mado.drawGraph ? null : Mado.loadScript(Mado.url('assets/js/graph.js')),
    data ? null : Mado.fetchSocialGraph(cfg.relays, pk, { max: +cfg.nav.graphMax || 100, timeout: cfg.advanced.timeoutMs }).catch(() => null)
  ]);
  if (fresh) { data = fresh; Mado.cache.set(key, data, cfg.advanced); }
  if (!document.body.contains(sec)) return;
  const info = sec.querySelector('.mado-graph-info');
  if (!data || !data.nodes.length || !Mado.drawGraph) { info.textContent = T.graphEmpty; return; }
  info.classList.remove('mado-status');
  info.innerHTML = `${T.graphFollows(Mado.fmtCount(data.follows, lang))} · <span class="mado-graph-mutual">${T.graphMutuals(Mado.fmtCount(data.mutuals, lang))}</span>` +
    (data.nodes.length < data.follows ? ` · ${T.graphShown(data.nodes.length)}` : '');
  const name = p.display_name || p.name || '';
  Mado.drawGraph(sec.querySelector('.mado-graph-box'), data, {
    center: { pk, name, picture: p.picture || '' },
    aria: info.textContent,
    label: d => (d.name || Mado.hexToNpub(d.pk).slice(0, 14) + '…') + (d.mutual ? ' · ' + T.graphMutual : ''),
    open: d => window.open('https://njump.me/' + Mado.hexToNpub(d.pk), '_blank', 'noopener'),
    t: { zoomIn: T.graphZoomIn, zoomOut: T.graphZoomOut, reset: T.graphReset }
  });
}

start();
})();
