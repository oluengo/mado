/* Mado — visor de Nostr (app/, MAD-006).
   Inicio (siguiendo y global), hilos, perfiles, avisos, publicar, responder, reaccionar, repostear,
   citar, zaps (como en el blog: WebLN o QR) y mensajes privados NIP-17. Usa el diseño de la web
   (tema, modo y letra) y la misma sesión que el admin y el blog. De serie solo para el dueño de la
   web (`app.access`). Todo va del navegador a los relays: no se guarda nada de nadie en el sitio;
   los mensajes privados se descifran solo en memoria.
   Necesita core.js, i18n.js, vendor/nostr-signer.js, signer.js y visitor.js (sesión y zaps). */
(async function () {
'use strict';
if (!window.Mado) return; // código bloqueado en esta web (ver core.js)
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = Mado.esc, now = () => Math.floor(Date.now() / 1000);
const SITE = new URL(window.MADO_SITE || '../', location.href).href;
const APP = document.getElementById('app');

let cfg = await Mado.loadConfig({ site: SITE });
const lang = Mado.resolveLang(cfg.site.lang);
const T = { ...Mado.t(lang), ...(((window.MADO_I18N || {}).APP || {})[lang] || window.MADO_I18N.APP.es) };
document.documentElement.lang = lang;
try {
  const [themes, fonts] = await Promise.all([Mado.loadThemes(), Mado.loadFonts()]);
  Mado.initMode(cfg.site.colorMode);
  Mado.applyTheme(themes.find(t => t.id === cfg.site.theme) || themes[0]);
  Mado.applyFont(fonts.find(f => f.id === cfg.site.font) || fonts[0]);
} catch {}
let owner = ''; try { owner = Mado.npubToHex(cfg.author.npub); } catch {}
const TO = cfg.advanced.timeoutMs || 7000;
const INDEXERS = ['wss://purplepag.es', 'wss://user.kindpag.es'];
const INSTALL = 'https://github.com/oluengo/mado#install'; // README › Install: fork o zip

/* ---------- Sesión (la del blog y el admin) y zaps (visitor.js) ---------- */
await Mado.loadScript(Mado.url('assets/js/visitor.js'));
const V = Mado.Visitor;
let zapTarget = {};
V.setup({ cfg, T, lang, author: () => zapTarget, published: () => {}, viewerChanged: () => boot() });
await V.ready();
const S = Mado.Signer;
S.amberKinds = [1, 6, 7, 9734];
const me = () => (S.session() || {}).pubkey || '';
const toast = V.toast;

/* ---------- Relays ---------- */
const relayCache = new Map(); // pubkey → { read, write, dm }
async function relaysOf(pk) {
  if (relayCache.has(pk)) return relayCache.get(pk);
  const out = { read: [], write: [], dm: [] };
  try {
    const ev = await Mado.query(Mado.mergeRelays(cfg.relays, INDEXERS), { authors: [pk], kinds: [10002, 10050], limit: 4 }, { timeout: Math.min(TO, 5000) });
    const last = k => ev.filter(e => e.kind === k && e.pubkey === pk).sort((a, b) => b.created_at - a.created_at)[0];
    const l = last(10002), d = last(10050);
    if (l) l.tags.filter(t => t[0] === 'r' && /^wss?:\/\//.test(t[1] || '')).forEach(t => { if (t[2] !== 'write') out.read.push(t[1]); if (t[2] !== 'read') out.write.push(t[1]); });
    if (d) out.dm = d.tags.filter(t => t[0] === 'relay' && /^wss?:\/\//.test(t[1] || '')).map(t => t[1]);
  } catch {}
  relayCache.set(pk, out);
  return out;
}
const readRelays = async () => Mado.mergeRelays((await relaysOf(me())).read, cfg.relays);
const writeRelays = async (...extra) => Mado.mergeRelays((await relaysOf(me())).write, cfg.relays, ...extra);

/* ---------- Perfiles (en memoria) ---------- */
const profiles = new Map(), wanted = new Set();
let profT = null;
function need(pks) {
  pks.forEach(pk => { if (pk && !profiles.has(pk)) wanted.add(pk); });
  if (!wanted.size || profT) return;
  profT = setTimeout(async () => {
    profT = null;
    const list = [...wanted]; wanted.clear();
    list.forEach(pk => profiles.set(pk, profiles.get(pk) || null));
    const relays = Mado.mergeRelays(cfg.relays, INDEXERS, await readRelays());
    for (let i = 0; i < list.length; i += 100) {
      const ev = await Mado.query(relays, { kinds: [0], authors: list.slice(i, i + 100) }, { timeout: Math.min(TO, 5000) });
      const best = new Map();
      ev.forEach(e => { const o = best.get(e.pubkey); if (!o || e.created_at > o.created_at) best.set(e.pubkey, e); });
      best.forEach((e, pk) => { try { profiles.set(pk, JSON.parse(e.content) || {}); } catch {} });
    }
    paintProfiles();
  }, 120);
}
const prof = pk => profiles.get(pk) || {};
const short = pk => { try { const n = Mado.hexToNpub(pk); return n.slice(0, 10) + '…' + n.slice(-4); } catch { return pk.slice(0, 8); } };
const nameOf = pk => { const p = prof(pk); return (p.display_name || p.name || '').trim() || short(pk); };
const pic = pk => prof(pk).picture || Mado.DEFAULT_AVATAR;
// Nombres y avatares se pintan cuando llegan los perfiles.
function paintProfiles() {
  $$('[data-name]').forEach(el => { el.textContent = nameOf(el.dataset.name); });
  $$('img[data-av]').forEach(el => { const u = pic(el.dataset.av); if (el.getAttribute('src') !== u) el.src = u; });
  $$('[data-zapbtn]').forEach(el => { const p = prof(el.dataset.zapbtn); el.hidden = !(p.lud16 || p.lud06); });
}
const nameEl = pk => `<span data-name="${pk}">${esc(nameOf(pk))}</span>`;
const avEl = (pk, cls = '') => `<a class="ap-av ${cls}" href="#/p/${pk}"><img data-av="${pk}" src="${esc(pic(pk))}" alt="" loading="lazy" onerror="this.src='${Mado.DEFAULT_AVATAR}'"></a>`;

/* ---------- Contenido ---------- */
// Referencias nostr: dentro del visor (perfiles e hilos), no en njump.
const decode = s => { try { return MadoNostr.nip19decode(s); } catch { return null; } };
function refHref(nid) {
  const d = decode(nid); if (!d) return '';
  if (d.type === 'npub') return '#/p/' + d.data;
  if (d.type === 'nprofile') return '#/p/' + d.data.pubkey;
  if (d.type === 'note') return '#/e/' + d.data;
  if (d.type === 'nevent') return '#/e/' + d.data.id;
  return '';
}
function body(e) {
  let h = Mado.linkify(e.content || '', t => '#/t/' + encodeURIComponent(t.toLowerCase()), Mado.imeta(e));
  const embeds = [];
  h = h.replace(/<a href="https:\/\/njump\.me\/((?:npub|nprofile|note|nevent|naddr)1[02-9ac-hj-np-z]+)" target="_blank" rel="noopener">[^<]*<\/a>/g, (m, nid) => {
    const d = decode(nid), href = refHref(nid);
    if (d && (d.type === 'npub' || d.type === 'nprofile')) { const pk = d.type === 'npub' ? d.data : d.data.pubkey; need([pk]); return `<a href="${href}">@${nameEl(pk)}</a>`; }
    if (d && (d.type === 'note' || d.type === 'nevent')) { const id = d.type === 'note' ? d.data : d.data.id; embeds.push(id); return ''; }
    return href ? `<a href="${href}">${nid.slice(0, 14)}…</a>` : m;
  });
  e.tags.filter(t => t[0] === 'q' && /^[0-9a-f]{64}$/.test(t[1] || '')).forEach(t => { if (!embeds.includes(t[1])) embeds.push(t[1]); });
  return h.trim().replace(/\n/g, '<br>') + embeds.map(id => `<div class="ap-embed" data-embed="${id}"></div>`).join('');
}
const events = new Map(); // id → evento (lo visto en esta sesión)
const remember = list => list.forEach(e => events.set(e.id, e));
async function getEvent(id, hints = []) {
  if (events.has(id)) return events.get(id);
  const ev = (await Mado.query(Mado.mergeRelays(hints, await readRelays(), cfg.relays), { ids: [id] }, { timeout: Math.min(TO, 5000) }))[0];
  if (ev) events.set(id, ev);
  return ev || null;
}
async function fillEmbeds(root = document) {
  for (const el of $$('[data-embed]:not([data-done])', root)) {
    el.dataset.done = '1';
    const ev = await getEvent(el.dataset.embed);
    if (ev && ev.kind === 1) { el.innerHTML = card(ev, { embed: true }); need([ev.pubkey]); }
    else el.remove();
  }
}

/* ---------- Iconos (trazo, sin emojis) ---------- */
const svg = (d, fill) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  home: svg('<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 3 2.5 15 0 18M12 3c-2.5 3-2.5 15 0 18"/>'),
  bell: svg('<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>'),
  mail: svg('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m3 7 9 6 9-6"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  reply: svg('<path d="M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.6A8 8 0 1 1 21 12z"/>'),
  repost: svg('<path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/>'),
  heart: svg('<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>'),
  zap: svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>', true),
  link: svg('<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>'),
  moon: svg('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  out: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'),
  back: svg('<path d="M15 18l-6-6 6-6"/>'),
  site: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18"/>')
};

/* ---------- Tarjeta de una nota ---------- */
const liked = new Set();
function card(e, o = {}) {
  if (e.kind === 6) {
    let inner = null; try { inner = JSON.parse(e.content); } catch {}
    const id = inner && inner.id || Mado.tag(e, 'e');
    if (inner && inner.id && Mado.verifyEvent(inner)) events.set(inner.id, inner);
    const target = events.get(id);
    return `<article class="ap-card ap-repost"><p class="ap-rp">${IC.repost} <a href="#/p/${e.pubkey}">${nameEl(e.pubkey)}</a> · ${esc(T.aReposted('').trim())}</p>
      ${target ? card(target, { inRepost: true }) : `<div class="ap-embed" data-embed="${esc(id || '')}"></div>`}</article>`;
  }
  const parent = Mado.replyParent(e), pTag = parent ? (e.tags.find(t => t[0] === 'p' && t[1] !== e.pubkey) || [])[1] : '';
  const mine = e.pubkey === me(), zapOk = prof(e.pubkey).lud16 || prof(e.pubkey).lud06;
  const acts = o.embed ? '' : `<div class="ap-acts">
    <button type="button" data-act="reply" data-id="${e.id}" title="${T.aReply}" aria-label="${T.aReply}">${IC.reply}</button>
    <button type="button" data-act="repost" data-id="${e.id}" title="${T.aRepost} / ${T.aQuote}" aria-label="${T.aRepost}">${IC.repost}</button>
    <button type="button" data-act="like" data-id="${e.id}" class="ap-like${liked.has(e.id) ? ' is-on' : ''}" title="${T.aLike}" aria-label="${T.aLike}">${IC.heart}</button>
    <button type="button" data-act="copy" data-id="${e.id}" title="${T.aCopy}" aria-label="${T.aCopy}">${IC.link}</button>
    <span class="ap-sp"></span>
    ${mine ? `<a class="ap-author" href="${esc(new URL('admin/', SITE).href)}" data-act="author">${T.aAuthorPanel}</a>` : ''}
    <button type="button" class="ap-zap" data-act="zap" data-id="${e.id}" data-zapbtn="${e.pubkey}" title="${T.aZap}"${zapOk ? '' : ' hidden'}>${IC.zap}<span>${T.aZap}</span></button>
  </div>`;
  return `<article class="ap-card${o.embed ? ' is-embed' : ''}${o.focus ? ' is-focus' : ''}" data-ev="${e.id}">
    <header class="ap-head">${avEl(e.pubkey)}
      <span class="ap-who"><a class="ap-name" href="#/p/${e.pubkey}">${nameEl(e.pubkey)}</a>
      <a class="ap-time" href="#/e/${e.id}" title="${new Date(e.created_at * 1000).toLocaleString()}">${esc(Mado.fmtDate(e.created_at, 'relative', lang))}</a></span></header>
    ${parent && !o.inThread ? `<p class="ap-inreply"><a href="#/e/${parent}">${esc(T.aInReply(''))}${pTag ? nameEl(pTag) : '…'}</a></p>` : ''}
    <div class="ap-body">${body(e)}</div>
    ${acts}</article>`;
}

/* ---------- Listas con «más antiguas» ---------- */
async function feed(el, filterFn, { empty = T.aEmpty, relays, onFirst } = {}) {
  let until = 0, busy = false;
  const list = document.createElement('div'); list.className = 'ap-list';
  const more = document.createElement('button'); more.className = 'mado-btn ap-more'; more.textContent = T.aMore; more.hidden = true;
  el.append(list, more);
  list.innerHTML = `<p class="ap-note">${T.aLoading}</p>`;
  const load = async () => {
    if (busy) return; busy = true; more.disabled = true;
    const f = filterFn(); if (!f) { list.innerHTML = `<p class="ap-note">${empty}</p>`; busy = false; return; }
    const filt = { ...f, limit: 40 }; if (until) filt.until = until - 1;
    const ev = (await Mado.query(relays || await readRelays(), filt, { timeout: TO })).sort((a, b) => b.created_at - a.created_at);
    if (!until) { list.innerHTML = ''; if (onFirst) onFirst(ev); }
    remember(ev);
    need(ev.flatMap(e => [e.pubkey, ...e.tags.filter(t => t[0] === 'p' && /^[0-9a-f]{64}$/.test(t[1] || '')).map(t => t[1])]).slice(0, 300));
    list.insertAdjacentHTML('beforeend', ev.map(e => card(e)).join(''));
    if (!list.children.length) list.innerHTML = `<p class="ap-note">${empty}</p>`;
    if (ev.length) until = ev[ev.length - 1].created_at;
    more.hidden = ev.length < 10; more.disabled = false; busy = false;
    fillEmbeds(list);
  };
  more.onclick = load;
  await load();
}

/* ---------- Vistas ---------- */
let follows = null;
async function getFollows() {
  if (follows) return follows;
  const ev = (await Mado.query(Mado.mergeRelays(await readRelays(), INDEXERS), { kinds: [3], authors: [me()], limit: 2 }, { timeout: TO }))
    .filter(e => e.pubkey === me()).sort((a, b) => b.created_at - a.created_at)[0];
  follows = ev ? [...new Set(ev.tags.filter(t => t[0] === 'p' && /^[0-9a-f]{64}$/.test(t[1] || '')).map(t => t[1]))] : [];
  return follows;
}
const tabs = (cur, items) => `<nav class="ap-seg" role="tablist">${items.map(([h, t]) => `<a role="tab" href="${h}"${cur === h ? ' class="is-on" aria-selected="true"' : ''}>${t}</a>`).join('')}</nav>`;
const pageHead = (title, extra = '') => `<div class="ap-pagehead"><h1 class="ap-title">${title}</h1>${extra}</div>`;
// Fila de «activos ahora»: quienes acaban de publicar en este feed.
function stories(ev) {
  const box = $('#ap-stories'); if (!box) return;
  const pks = [...new Set(ev.map(e => e.pubkey))].filter(p => p !== me()).slice(0, 16);
  box.hidden = pks.length < 3;
  box.innerHTML = `<span class="ap-stories-h">${T.aActive}</span><div class="ap-stories-row">${pks.map(pk => `<a class="ap-story" href="#/p/${pk}"><span class="ap-ring"><img data-av="${pk}" src="${esc(pic(pk))}" alt="" loading="lazy" onerror="this.src='${Mado.DEFAULT_AVATAR}'"></span><span class="ap-story-n" data-name="${pk}">${esc(nameOf(pk))}</span></a>`).join('')}</div>`;
}
const composer = () => `<form class="ap-inline" id="ap-inline">${me() ? `<img class="ap-inline-av" data-av="${me()}" src="${esc(pic(me()))}" alt="" onerror="this.src='${Mado.DEFAULT_AVATAR}'">` : ''}
  <div class="ap-inline-box"><textarea name="text" rows="1" placeholder="${T.aWritePh}" aria-label="${T.aWrite}"></textarea>
  <div class="ap-inline-row"><span class="ap-sp"></span><button class="mado-btn mado-primary" disabled>${T.aPost}</button></div></div></form>`;
function bindComposer() {
  const f = $('#ap-inline'); if (!f) return;
  const ta = f.text, btn = f.querySelector('button');
  ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 320) + 'px'; btn.disabled = !ta.value.trim(); };
  f.onsubmit = async e => {
    e.preventDefault(); const text = ta.value.trim(); if (!text) return;
    btn.disabled = true;
    try { const ev = await signPublish('post', { kind: 1, created_at: now(), content: text, tags: textTags(text) }); if (ev) { ta.value = ''; ta.oninput(); toast(T.aPublished, 'ok'); afterPost(ev); } }
    catch (err) { fail(err); }
    btn.disabled = !ta.value.trim();
  };
}

async function viewHome(global, tag) {
  const cur = tag ? '' : global ? '#/global' : '#/';
  APP.innerHTML = (tag ? pageHead('#' + esc(tag), `<a class="mado-btn" href="#/global">${T.aGlobal}</a>`) : pageHead(T.aHome, tabs(cur, [['#/', T.aFollowing], ['#/global', T.aGlobal]]))) +
    (tag ? '' : `<section class="ap-stories" id="ap-stories" hidden></section>${composer()}`) + '<div id="ap-feed"></div>';
  bindComposer();
  const el = $('#ap-feed');
  if (tag) return feed(el, () => ({ kinds: [1], '#t': [tag] }), { relays: Mado.mergeRelays(cfg.relays, await readRelays()) });
  if (global) return feed(el, () => ({ kinds: [1, 6] }), { relays: Mado.mergeRelays(cfg.relays), onFirst: stories });
  const f = await getFollows();
  if (!f.length) { el.innerHTML = `<p class="ap-note">${T.aNoFollows}</p>`; return; }
  return feed(el, () => ({ kinds: [1, 6], authors: f.slice(0, 500) }), { onFirst: stories });
}

// Panel que se desliza sobre el feed (en móvil, a pantalla completa). Al cerrarlo, el feed sigue donde estaba.
function openSheet(html) {
  let w = $('#ap-sheet');
  if (!w) {
    w = document.createElement('div'); w.id = 'ap-sheet'; w.className = 'ap-sheet-wrap';
    w.innerHTML = '<div class="ap-scrim" data-act="close-sheet"></div><section class="ap-sheet" role="dialog" aria-modal="true"></section>';
    document.body.appendChild(w);
    requestAnimationFrame(() => w.classList.add('is-open'));
    document.body.classList.add('ap-locked');
  }
  $('.ap-sheet', w).innerHTML = html;
}
function closeSheet() {
  const w = $('#ap-sheet'); if (!w) return;
  w.classList.remove('is-open'); document.body.classList.remove('ap-locked');
  setTimeout(() => w.remove(), 260);
}
async function viewThread(id) {
  openSheet(`<header class="ap-sheet-head"><button type="button" class="ap-icon" data-act="close-sheet" aria-label="${T.aClose}" title="${T.aClose}">${IC.close}</button><h2 class="ap-sheet-t">${T.aThread}</h2></header><div class="ap-sheet-body" id="ap-thread"><p class="ap-note">${T.aLoading}</p></div>`);
  const ev = await getEvent(id);
  const box = $('#ap-thread');
  if (!ev) { box.innerHTML = `<p class="ap-note">${T.aEmpty}</p>`; return; }
  // Raíz del hilo: la «e» marcada root; sin marcas (forma antigua), la primera «e»; si no, la propia nota.
  const es = ev.tags.filter(t => t[0] === 'e' && /^[0-9a-f]{64}$/.test(t[1] || ''));
  const rootId = ((es.find(t => t[3] === 'root') || (es.some(t => t[3]) ? null : es[0])) || [])[1] || (es.find(t => t[3] === 'reply') || [])[1] || ev.id;
  const root = rootId === ev.id ? ev : (await getEvent(rootId)) || ev;
  const replies = (await Mado.query(Mado.mergeRelays(await readRelays(), (await relaysOf(root.pubkey)).read), { kinds: [1], '#e': [root.id], limit: 300 }, { timeout: TO }))
    .filter(e => e.id !== root.id).sort((a, b) => a.created_at - b.created_at);
  remember(replies);
  if (!events.has(ev.id)) replies.push(ev);
  need([root.pubkey, ...replies.map(e => e.pubkey)]);
  const kids = new Map();
  replies.forEach(e => { const p = Mado.replyParent(e) || root.id; const k = kids.get(p) || []; k.push(e); kids.set(p, k); });
  const known = new Set([root.id, ...replies.map(e => e.id)]);
  // Respuestas cuyo padre no llegó: cuelgan de la raíz.
  replies.forEach(e => { const p = Mado.replyParent(e); if (p && !known.has(p)) { const k = kids.get(root.id) || []; if (!k.includes(e)) k.push(e); kids.set(root.id, k); } });
  const tree = (pid, depth) => (kids.get(pid) || []).map(e => `<div class="ap-branch" style="--d:${Math.min(depth, 4)}">${card(e, { inThread: true, focus: e.id === id })}${tree(e.id, depth + 1)}</div>`).join('');
  box.innerHTML = card(root, { focus: root.id === id }) + tree(root.id, 1);
  fillEmbeds(box);
  const f = $(`[data-ev="${id}"]`, box); if (f && f !== box.firstElementChild) f.scrollIntoView({ block: 'center' });
  const rf = document.createElement('div'); rf.innerHTML = `<form class="ap-sheet-reply" id="ap-sheet-reply"><input name="text" placeholder="${esc(T.aReplyTo(nameOf((events.get(id) || root).pubkey)))}…" autocomplete="off"><button class="ap-send" aria-label="${T.aReply}">${IC.plus}</button></form>`;
  const sheet = $('.ap-sheet'); if (sheet && !$('#ap-sheet-reply')) sheet.appendChild(rf.firstElementChild);
  const form = $('#ap-sheet-reply');
  if (form) form.onsubmit = e => { e.preventDefault(); const target = events.get(id) || root; compose({ parent: target, text: form.text.value }); form.text.value = ''; };
}

async function viewProfile(pk) {
  need([pk]);
  const p = () => prof(pk);
  APP.innerHTML = `<section class="ap-profile" id="ap-prof"></section><div id="ap-feed"></div>`;
  const draw = () => {
    const x = p(), ln = x.lud16 || '', web = x.website || '';
    $('#ap-prof').innerHTML = `<div class="ap-banner"${x.banner ? ` style="background-image:url('${esc(x.banner)}')"` : ''}></div>
      <div class="ap-prow">${avEl(pk, 'is-big')}<div><h2 class="ap-h">${nameEl(pk)}</h2>
        <p class="ap-muted">${esc(x.nip05 || short(pk))}</p></div></div>
      ${x.about ? `<div class="ap-about">${Mado.linkify(x.about).replace(/\n/g, '<br>')}</div>` : ''}
      <p class="ap-muted">${web ? `<a href="${esc(/^https?:/.test(web) ? web : 'https://' + web)}" target="_blank" rel="noopener">${esc(web.replace(/^https?:\/\//, ''))}</a>` : ''}${ln ? `${web ? ' · ' : ''}<span class="ap-ln">${IC.zap} ${esc(ln)}</span>` : ''}</p>
      <div class="ap-prow-acts">${pk !== me() ? `<a class="mado-btn mado-primary" href="#/dm/${pk}">${IC.mail} ${T.aMessage}</a>` : ''}<a class="mado-btn" href="https://njump.me/${Mado.hexToNpub(pk)}" target="_blank" rel="noopener">${T.aOther}</a>
        ${pk === me() ? `${pk === owner ? `<a class="mado-btn" href="${esc(new URL('admin/', SITE).href)}">${IC.gear} ${T.aSettings}</a>` : ''}<button type="button" class="mado-btn" data-act="mode">${IC.moon} ${T.toggleMode}</button><button type="button" class="mado-btn" data-act="logout">${IC.out} ${T.aLogout}</button>` : ''}</div>`;
  };
  draw();
  const t = setInterval(() => { if (!document.getElementById('ap-prof')) return clearInterval(t); if (profiles.get(pk)) { draw(); clearInterval(t); } }, 300);
  await feed($('#ap-feed'), () => ({ kinds: [1, 6], authors: [pk] }), { relays: Mado.mergeRelays((await relaysOf(pk)).write, await readRelays()) });
}

async function viewNotif() {
  APP.innerHTML = `${pageHead(T.aNotif)}<div id="ap-notif"><p class="ap-note">${T.aLoading}</p></div>`;
  const key = 'mado-app-seen:' + me(), seen = +Mado.store.get(key) || 0;
  const ev = (await Mado.query(await readRelays(), { kinds: [1, 6, 7, 9735], '#p': [me()], limit: 80 }, { timeout: TO }))
    .filter(e => e.pubkey !== me()).sort((a, b) => b.created_at - a.created_at);
  remember(ev);
  Mado.store.set(key, now()); badge(0);
  const who = e => e.kind === 9735 ? (() => { try { return JSON.parse(Mado.tag(e, 'description') || '{}').pubkey || e.pubkey; } catch { return e.pubkey; } })() : e.pubkey;
  need(ev.map(who));
  const target = e => { const es = e.tags.filter(t => t[0] === 'e'); return (es[es.length - 1] || [])[1] || ''; };
  const row = e => {
    const pk = who(e), isNew = e.created_at > seen ? ' is-new' : '';
    if (e.kind === 1) {
      const reply = !!Mado.replyParent(e);
      return `<div class="ap-n${isNew}"><p class="ap-nh">${avEl(pk, 'is-sm')} <b>${nameEl(pk)}</b> ${reply ? T.nReply : T.nMention}</p>${card(e)}</div>`;
    }
    const verb = e.kind === 7 ? `${T.nReact} ${esc(e.content && e.content !== '+' ? e.content.slice(0, 8) : '♥')}` : e.kind === 6 ? T.nRepost : T.nZap(Mado.fmtCount(Mado.zapSats(e), lang));
    const t = target(e);
    return `<div class="ap-n${isNew}"><p class="ap-nh">${avEl(pk, 'is-sm')} <b>${nameEl(pk)}</b> ${verb}${t ? ` · <a href="#/e/${t}">${esc(Mado.fmtDate(e.created_at, 'relative', lang))}</a>` : ''}</p></div>`;
  };
  $('#ap-notif').innerHTML = ev.length ? ev.map(row).join('') : `<p class="ap-note">${T.aEmpty}</p>`;
  fillEmbeds($('#ap-notif'));
}
async function checkBadge() {
  if (!me()) return;
  const seen = +Mado.store.get('mado-app-seen:' + me()) || 0;
  const ev = await Mado.query(await readRelays(), { kinds: [1, 6, 7, 9735], '#p': [me()], since: seen + 1, limit: 100 }, { timeout: TO });
  badge(ev.filter(e => e.pubkey !== me()).length);
}
function badge(n) { const b = $('#ap-badge'); if (b) { b.textContent = n > 99 ? '99+' : String(n); b.hidden = !n; } }

/* ---------- Mensajes privados (NIP-17) ---------- */
const dm = { loaded: false, msgs: new Map(), busy: false }; // id del mensaje → { id, from, to, at, text }
async function loadDms(onProgress) {
  if (dm.busy) return; dm.busy = true;
  const mine = await relaysOf(me());
  const relays = Mado.mergeRelays(mine.dm, mine.read, cfg.relays);
  const wraps = await Mado.query(relays, { kinds: [1059], '#p': [me()], limit: 300 }, { timeout: TO });
  let i = 0;
  for (const w of wraps) {
    i++; if (onProgress) onProgress(i, wraps.length);
    if (dm.msgs.has('w:' + w.id)) continue;
    try {
      const seal = JSON.parse(await S.decrypt(w.pubkey, w.content));
      if (!seal || seal.kind !== 13 || !MadoNostr.verify(seal)) continue;
      const r = JSON.parse(await S.decrypt(seal.pubkey, seal.content));
      if (!r || r.kind !== 14 || r.pubkey !== seal.pubkey) continue;
      const to = r.tags.filter(t => t[0] === 'p').map(t => t[1]);
      dm.msgs.set('w:' + w.id, true);
      dm.msgs.set(r.id || w.id, { id: r.id || w.id, from: r.pubkey, to, at: r.created_at, text: String(r.content || '') });
    } catch {}
  }
  dm.loaded = true; dm.busy = false;
}
const peerOf = m => m.from === me() ? (m.to.find(p => p !== me()) || me()) : m.from;
const allMsgs = () => [...dm.msgs.values()].filter(m => m && m.id);

async function viewDms(peer) {
  APP.innerHTML = `${pageHead(T.dmTitle)}<p class="ap-muted ap-lead">${T.dmPriv}</p><div id="ap-dm"></div>`;
  const box = $('#ap-dm');
  if (!S.canEncrypt()) { box.innerHTML = `<p class="ap-note">${T.dmNo}</p>`; return; }
  if (!dm.loaded) {
    box.innerHTML = `<p class="ap-note">${T.aLoading}</p>`;
    await loadDms((a, b) => { const n = $('#ap-dm .ap-note'); if (n) n.textContent = T.dmDecrypt(a, b); });
  }
  if (peer) return drawChat(box, peer);
  const convs = new Map();
  allMsgs().forEach(m => { const p = peerOf(m), o = convs.get(p); if (!o || m.at > o.at) convs.set(p, m); });
  need([...convs.keys()]);
  box.innerHTML = `<form class="ap-row" id="ap-dmnew"><input name="to" placeholder="${T.dmTo}" autocomplete="off" spellcheck="false"><button class="mado-btn">${T.dmNew}</button></form>
    ${convs.size ? [...convs.entries()].sort((a, b) => b[1].at - a[1].at).map(([p, m]) => `<a class="ap-conv" href="#/dm/${p}">${avEl(p, 'is-sm')}<span><b>${nameEl(p)}</b><br><span class="ap-muted">${esc((m.from === me() ? T.dmYou + ': ' : '') + m.text.slice(0, 80))}</span></span><span class="ap-time">${esc(Mado.fmtDate(m.at, 'relative', lang))}</span></a>`).join('') : `<p class="ap-note">${T.dmEmpty}</p>`}`;
  $('#ap-dmnew').onsubmit = e => {
    e.preventDefault();
    const v = e.target.to.value.trim().replace(/^nostr:/, ''), d = decode(v);
    const pk = d && d.type === 'npub' ? d.data : d && d.type === 'nprofile' ? d.data.pubkey : /^[0-9a-f]{64}$/.test(v) ? v : '';
    if (!pk) return toast(T.dmBadTo, 'err');
    location.hash = '#/dm/' + pk;
  };
}
function drawChat(box, peer) {
  need([peer]);
  const msgs = allMsgs().filter(m => peerOf(m) === peer).sort((a, b) => a.at - b.at);
  box.innerHTML = `<p><a href="#/dm">${T.aBack}</a> · <a href="#/p/${peer}">${nameEl(peer)}</a></p>
    <div class="ap-chat">${msgs.map(m => `<div class="ap-msg${m.from === me() ? ' is-me' : ''}"><div>${Mado.linkify(m.text).replace(/\n/g, '<br>')}</div><span class="ap-time">${esc(Mado.fmtDate(m.at, 'relative', lang))}</span></div>`).join('') || `<p class="ap-note">${T.dmEmpty}</p>`}</div>
    <form class="ap-row" id="ap-dmsend"><textarea name="text" rows="2" placeholder="${T.dmPh}"></textarea><button class="mado-btn mado-primary">${T.dmSend}</button></form>`;
  const c = $('.ap-chat', box); c.scrollTop = c.scrollHeight;
  $('#ap-dmsend').onsubmit = async e => {
    e.preventDefault();
    const text = e.target.text.value.trim(); if (!text) return;
    const btn = e.target.querySelector('button'); btn.disabled = true;
    try { await sendDm(peer, text); e.target.text.value = ''; toast(T.dmSent, 'ok'); drawChat(box, peer); }
    catch (err) { toast(err && err.code === 'nip44' ? T.dmNo : T.vSignErr, 'err'); }
    btn.disabled = false;
  };
}
// Mensaje (kind 14, sin firmar) → sello (kind 13, firmado por quien escribe, cifrado para cada uno)
// → envoltorio (kind 1059, clave de un solo uso). Una copia para quien recibe y otra para uno mismo.
async function sendDm(peer, text) {
  const rumor = { pubkey: me(), created_at: now(), kind: 14, tags: [['p', peer]], content: text };
  rumor.id = MadoNostr.rumorId(rumor);
  const seal = async to => S.sign({ kind: 13, created_at: now() - Math.floor(Math.random() * 172800), tags: [], content: await S.encrypt(to, JSON.stringify(rumor)) });
  const theirs = await relaysOf(peer), mine = await relaysOf(me());
  const toPeer = MadoNostr.giftWrap(await seal(peer), peer);
  const r1 = await Mado.publish(Mado.mergeRelays(theirs.dm.length ? theirs.dm : theirs.read, theirs.dm.length ? [] : cfg.relays), toPeer, TO);
  if (!Object.values(r1).some(r => r.ok)) throw new Error('pub');
  if (peer !== me()) {
    const toMe = MadoNostr.giftWrap(await seal(me()), me());
    await Mado.publish(Mado.mergeRelays(mine.dm.length ? mine.dm : mine.read, mine.dm.length ? [] : cfg.relays), toMe, TO);
  }
  dm.msgs.set(rumor.id, { id: rumor.id, from: me(), to: [peer], at: rumor.created_at, text });
}

/* ---------- Escribir, responder, citar, repostear, reaccionar ---------- */
const onauth = url => { try { window.open(url, '_blank', 'noopener'); } catch {} toast(T.vBunkerAuth); };
// Firma y publica. Con Amber la página se va y vuelve: la operación queda guardada y se retoma.
async function signPublish(act, tmpl, extraRelays = []) {
  S.setOp({ name: 'app', act, hash: location.hash, tmpl, extraRelays });
  const ev = await S.sign(tmpl, onauth);
  S.doneOp();
  return publishEv(ev, extraRelays);
}
async function publishEv(ev, extraRelays = []) {
  const res = await Mado.publish(await writeRelays(extraRelays), ev, TO);
  if (!Object.values(res).some(r => r.ok)) { toast(T.aPubFail, 'err'); return null; }
  remember([ev]);
  return ev;
}
const fail = e => { if (e instanceof S.AmberAway) return; S.doneOp(); toast(T.vSignErr, 'err'); };

function textTags(text) {
  const tags = [];
  (text.match(/(^|\s)#([\p{L}\p{N}_]+)/gu) || []).forEach(m => { const t = m.trim().slice(1).toLowerCase(); if (!tags.some(x => x[1] === t)) tags.push(['t', t]); });
  (text.match(/nostr:(npub|nprofile)1[02-9ac-hj-np-z]+/g) || []).forEach(m => { const d = decode(m.slice(6)); const pk = d && (d.type === 'npub' ? d.data : d.data.pubkey); if (pk && !tags.some(x => x[0] === 'p' && x[1] === pk)) tags.push(['p', pk]); });
  return tags;
}
function compose({ parent = null, quote = null, text: initial = '' } = {}) {
  const d = document.createElement('dialog'); d.className = 'mado-sheet';
  const title = parent ? T.aReplyTo(esc(nameOf(parent.pubkey))) : quote ? T.aQuote : T.aWrite;
  d.innerHTML = `<form method="dialog" class="mado-sheet-box ap-compose"><h2>${title}</h2>
    ${quote ? `<div class="ap-quoted">${card(quote, { embed: true })}</div>` : ''}
    <textarea name="text" rows="5" placeholder="${parent ? T.vCommentPh : quote ? T.aQuotePh : T.aWritePh}"></textarea>
    <button type="button" class="mado-btn mado-primary" data-send>${parent ? T.aReply : T.aPost}</button>
    <button value="cancel" class="mado-link">${T.vCancel}</button></form>`;
  document.body.appendChild(d);
  d.addEventListener('close', () => setTimeout(() => d.remove(), 50));
  d.showModal();
  const ta = d.querySelector('textarea'); ta.value = initial; ta.focus();
  d.querySelector('[data-send]').onclick = async () => {
    const text = ta.value.trim(); if (!text && !quote) return;
    let tmpl;
    if (parent) {
      const rootT = parent.tags.find(t => t[0] === 'e' && t[3] === 'root');
      const tags = rootT ? [['e', rootT[1], rootT[2] || '', 'root', rootT[4] || ''], ['e', parent.id, '', 'reply', parent.pubkey]] : [['e', parent.id, '', 'root', parent.pubkey]];
      const ps = [parent.pubkey, ...parent.tags.filter(t => t[0] === 'p').map(t => t[1])].filter(p => p && p !== me());
      [...new Set(ps)].forEach(p => tags.push(['p', p]));
      tmpl = { kind: 1, created_at: now(), content: text, tags: [...tags, ...textTags(text).filter(t => !tags.some(x => x[0] === t[0] && x[1] === t[1]))] };
    } else if (quote) {
      const ne = MadoNostr.neventEncode({ id: quote.id, author: quote.pubkey });
      tmpl = { kind: 1, created_at: now(), content: (text ? text + '\n\n' : '') + 'nostr:' + ne, tags: [['q', quote.id, '', quote.pubkey], ['p', quote.pubkey], ...textTags(text)] };
    } else tmpl = { kind: 1, created_at: now(), content: text, tags: textTags(text) };
    const btn = d.querySelector('[data-send]'); btn.disabled = true;
    try {
      const extra = parent ? (await relaysOf(parent.pubkey)).read : quote ? (await relaysOf(quote.pubkey)).read : [];
      const ev = await signPublish(parent ? 'reply' : 'post', tmpl, extra);
      if (ev) { d.close(); toast(T.aPublished, 'ok'); afterPost(ev); }
    } catch (e) { fail(e); }
    btn.disabled = false;
  };
}
function afterPost(ev) {
  const r = route();
  if (r[0] === 'e') return viewThread(r[1]);
  const list = $('.ap-list'); if (list && (r[0] === '' || r[0] === 'global' || r[0] === 'p')) { list.insertAdjacentHTML('afterbegin', card(ev)); fillEmbeds(list); }
}
function repostMenu(e) {
  const d = document.createElement('dialog'); d.className = 'mado-sheet';
  d.innerHTML = `<form method="dialog" class="mado-sheet-box"><h2>${T.aRepostQ}</h2>
    <button type="button" class="mado-btn mado-primary" data-r>${IC.repost} ${T.aRepost}</button>
    <button type="button" class="mado-btn" data-q>${T.aQuote}</button>
    <button value="cancel" class="mado-link">${T.vCancel}</button></form>`;
  document.body.appendChild(d); d.addEventListener('close', () => setTimeout(() => d.remove(), 50)); d.showModal();
  d.querySelector('[data-q]').onclick = () => { d.close(); compose({ quote: e }); };
  d.querySelector('[data-r]').onclick = async () => {
    d.close();
    const tmpl = { kind: 6, created_at: now(), content: JSON.stringify(e), tags: [['e', e.id, (cfg.relays[0] || '')], ['p', e.pubkey]] };
    try { if (await signPublish('repost', tmpl, (await relaysOf(e.pubkey)).read)) toast(T.aRepostDone, 'ok'); } catch (err) { fail(err); }
  };
}
async function like(e, btn) {
  if (liked.has(e.id)) return;
  const tmpl = { kind: 7, created_at: now(), content: '+', tags: [['e', e.id, '', e.pubkey], ['p', e.pubkey], ['k', String(e.kind)]] };
  try { if (await signPublish('like', tmpl, (await relaysOf(e.pubkey)).read)) { liked.add(e.id); $$(`[data-act=like][data-id="${e.id}"]`).forEach(b => b.classList.add('is-on')); } } catch (err) { fail(err); }
}
document.addEventListener('click', async ev => {
  const b = ev.target.closest && ev.target.closest('[data-act]'); if (!b || !APP.contains(b) && !b.closest('.ap-dock') && !b.closest('#ap-sheet')) return;
  const act = b.dataset.act;
  if (act === 'close-sheet') { ev.preventDefault(); return closeThread(); }
  if (act === 'mode') return Mado.toggleMode();
  if (act === 'author') { try { Mado.store.set('mado-admin-mode', 'author'); } catch {} return; }
  if (act === 'login') return V.login();
  if (act === 'logout') { await V.logout(); return; }
  if (act === 'write') return compose();
  const e = events.get(b.dataset.id); if (!e) return;
  ev.preventDefault();
  if (act === 'reply') compose({ parent: e });
  else if (act === 'repost') repostMenu(e);
  else if (act === 'like') like(e, b);
  else if (act === 'zap') { zapTarget = prof(e.pubkey); V.zap({ id: e.id, pubkey: e.pubkey, kind: e.kind, isArticle: false }); }
  else if (act === 'copy') { try { await navigator.clipboard.writeText('https://njump.me/' + MadoNostr.neventEncode({ id: e.id, author: e.pubkey })); toast(T.aCopied, 'ok'); } catch {} }
});

/* ---------- Estructura, acceso y rutas ---------- */
const route = () => (location.hash.replace(/^#\/?/, '') || '').split('/');
function top() {
  const pk = me(), ok = allowed();
  const logo = owner ? `<img data-av="${owner}" src="${esc(pic(owner))}" alt="" onerror="this.src='${Mado.DEFAULT_AVATAR}'">` : IC.site;
  const item = (href, ic, label, extra = '') => `<a class="ap-dk" href="${href}" title="${label}" aria-label="${label}">${ic}${extra}<span class="ap-dk-l">${label}</span></a>`;
  return `<nav class="ap-dock" aria-label="${T.aTitle}">
    <a class="ap-dk ap-dk-site" href="${esc(SITE)}" title="${esc(cfg.site.title || T.aSite)}" aria-label="${T.aSite}">${logo}</a>
    ${ok ? item('#/', IC.home, T.aHome) + item('#/global', IC.globe, T.aGlobal) +
      `<button type="button" class="ap-dk ap-dk-write" data-act="write" title="${T.aWrite}" aria-label="${T.aWrite}">${IC.plus}</button>` +
      item('#/notif', IC.bell, T.aNotif, '<span id="ap-badge" class="ap-badge" hidden></span>') + item('#/dm', IC.mail, T.aDm) +
      `<a class="ap-dk ap-dk-me" href="#/p/${pk}" title="${T.aProfile}" aria-label="${T.aProfile}"><img data-av="${pk}" src="${esc(pic(pk))}" alt="" onerror="this.src='${Mado.DEFAULT_AVATAR}'"></a>` : ''}
    <button type="button" class="ap-dk ap-dk-mode" data-act="mode" title="${T.toggleMode}" aria-label="${T.toggleMode}">${IC.moon}</button>
  </nav>`;
}
const allowed = () => { const pk = me(); return !!pk && (cfg.app.access === 'all' ? true : !!owner && pk === owner); };
// La vista de fondo (inicio, perfil…) se conserva al abrir un hilo, para volver al mismo sitio.
let baseKey = null;
function closeThread() { if (route()[0] !== 'e') return closeSheet(); if (baseKey !== null && history.length > 1) history.back(); else location.hash = '#/'; }
function render() {
  const r = route();
  $$('.ap-dock a.ap-dk').forEach(a => a.classList.toggle('is-on', a.getAttribute('href') === '#/' + (r[0] === 't' ? 'global' : r[0]) + (r[0] === 'p' ? '/' + r[1] : '')));
  if (r[0] === 'e' && r[1]) {
    if (baseKey === null) { baseKey = ''; viewHome(false); }
    return viewThread(r[1]);
  }
  closeSheet();
  const key = r.join('/');
  if (key === baseKey && APP.children.length) return;
  baseKey = key;
  window.scrollTo(0, 0);
  if (r[0] === 'p' && r[1]) return viewProfile(r[1]);
  if (r[0] === 'notif') return viewNotif();
  if (r[0] === 'dm') return viewDms(r[1]);
  if (r[0] === 't' && r[1]) return viewHome(true, decodeURIComponent(r[1]));
  return viewHome(r[0] === 'global');
}
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#ap-sheet') && !document.querySelector('dialog[open]')) closeThread(); });
let booted = false;
async function boot() {
  if (owner) need([owner]);
  document.title = (cfg.site.title ? cfg.site.title + ' · ' : '') + T.aTitle;
  document.getElementById('ap-header').innerHTML = top();
  baseKey = null;
  const pk = me();
  // Copia sin dueño (p. ej. la plantilla /mado/app/): no hay a quién dejar entrar; se explica cómo instalar la propia.
  if (!owner && cfg.app.access !== 'all') {
    APP.innerHTML = `<section class="ap-gate"><p>${T.aNoOwner}</p><p><a class="mado-btn mado-primary" href="${INSTALL}">${T.aInstall} →</a> <a class="mado-btn" href="${esc(SITE)}">${T.aSite}</a></p></section>`;
    return;
  }
  if (!pk) {
    APP.innerHTML = `<section class="ap-gate"><div class="ap-gate-orb" aria-hidden="true"></div><p class="ap-gate-k">${esc(cfg.site.title || T.aSite)}</p><h1 class="ap-gate-t">${T.aTitle}</h1><p class="ap-gate-lead">${T.aIntro}</p><p>${T.aLoginText}</p><p><button type="button" class="mado-btn mado-primary ap-big" data-act="login">${T.aLogin}</button> <a class="mado-btn ap-big" href="${esc(SITE)}">${T.aSite}</a></p><p class="ap-muted">${T.vNever}</p></section>`;
    return;
  }
  if (!allowed()) {
    APP.innerHTML = `<section class="ap-gate"><p>${owner ? T.aNotOwner : T.aNoOwner}</p><p><button type="button" class="mado-btn" data-act="logout">${T.aLogout}</button> <a class="mado-btn" href="${esc(SITE)}">${T.aSite}</a></p></section>`;
    return;
  }
  follows = null; dm.loaded = false; dm.msgs.clear();
  need([pk]);
  if (!booted) { booted = true; window.addEventListener('hashchange', () => { if (allowed()) render(); }); }
  render();
  checkBadge();
}

// Vuelta de Amber: se guarda el resultado y se retoma lo que se estaba haciendo.
if (/[?&]amber=/.test(location.search)) {
  S.collect();
  const op = S.getOp();
  if (op && op.name === 'blog-login') { try { await S.loginAmber(); } catch {} S.doneOp(); }
  else if (op && op.name === 'app') {
    try { const ev = await S.sign(op.tmpl, onauth); S.doneOp(); if (await publishEv(ev, op.extraRelays || [])) toast(T.aPublished, 'ok'); }
    catch (e) { fail(e); }
  } else if (op && op.name === 'blog' && op.act === 'zap') {
    const tg = k => (op.tmpl.tags.find(t => t[0] === k) || [])[1];
    V.resume(op, { id: tg('e'), pubkey: tg('p'), kind: +tg('k') || 1, isArticle: false });
  }
}
boot();
})();
