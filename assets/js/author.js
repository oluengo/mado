/* Mado — panel de autor (dentro de la página de configuración).
   Solo con la sesión del autor de la web (extensión, Amber o bunker). Escribir y editar artículos
   (NIP-23) con la vista previa del diseño del blog, borradores (kind 30024), publicar notas,
   ver y contestar comentarios, menciones y zaps, y estadísticas por artículo. Borrar artículos y
   borradores (NIP-09, kind 5); al publicar, se borra el borrador de ese artículo.
   Lo carga admin.js al abrir «Panel de autor». */
(function () {
'use strict';
const AU = Mado.Author = {};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = Mado.esc;
let X = null;          // contexto del admin: { cfg(), a(), SITE, SITE_HREF, pk, lang(), msg() }
let root = null, tab = 'list';
const data = { events: [], articles: [], notes: [], stats: {}, titles: new Map(), activity: null, profiles: {} };
const now = () => Math.floor(Date.now() / 1000);
const a = (...x) => X.a(...x);
const cfg = () => X.cfg();
const LOCAL = () => 'mado-author-edit:' + Mado.siteKey(X.SITE_HREF);

/* ---------- Firmar y publicar ---------- */
const relays = () => Mado.mergeRelays(cfg().relays, (Mado.store.get('mado-relays:' + X.pk) || {}).data || []);
async function signPublish(act, tmpl, extra = {}) {
  const S = Mado.Signer;
  S.setOp({ name: 'author', act, tmpl, extra });
  const ev = await S.sign(tmpl, url => { try { window.open(url, '_blank', 'noopener'); } catch {} X.msg(a('bunkerAuth')); });
  S.doneOp();
  X.msg(a('publishing'));
  const rs = relays(), res = await Mado.publish(rs, ev, cfg().advanced.timeoutMs);
  const ok = Object.values(res).filter(r => r.ok).length;
  if (!ok) throw Object.assign(new Error('publish'), { code: 'publish' });
  Mado.store.clear('mado-cache:'); // el blog verá lo nuevo en este navegador
  return { ev, ok, total: rs.length };
}
const fail = e => {
  if (e instanceof Mado.Signer.AmberAway) return;
  Mado.Signer.doneOp();
  X.msg(e && e.code === 'publish' ? a('publishFail') : e && e.code === 'bunker-timeout' ? a('bunkerTimeout') : a('signErr') + (e && e.message && !/^(signer|publish)$/.test(e.message) ? ' ' + e.message : ''), 'err');
};

/* ---------- Datos ---------- */
const tagv = (e, k) => (e.tags.find(t => t[0] === k) || [])[1] || '';
async function load() {
  X.msg(a('auLoading'));
  const ev = await Mado.fetchMany(relays(), { authors: [X.pk], kinds: [30023, 30024, 1, 5] }, 600, cfg().advanced.timeoutMs);
  const mine = ev.filter(e => e.pubkey === X.pk);
  const deleted = Mado.deletions(mine, X.pk);
  const latest = kind => {
    const m = new Map();
    mine.filter(e => e.kind === kind && tagv(e, 'd') && !deleted.has(e))
      .forEach(e => { const d = tagv(e, 'd'), o = m.get(d); if (!o || e.created_at > o.created_at) m.set(d, e); });
    return m;
  };
  const pub = latest(30023), drafts = latest(30024);
  const list = [];
  // `draft`: borrador más nuevo que lo publicado (el que se edita). `oldDraft`: uno más antiguo que no
  // se enseña (de antes de MAD-007); se borra al publicar o al borrar el artículo.
  pub.forEach((e, d) => { const dr = drafts.get(d); list.push({ d, pub: e, draft: dr && dr.created_at > e.created_at ? dr : null, oldDraft: dr && dr.created_at <= e.created_at ? dr : null }); });
  drafts.forEach((e, d) => { if (!pub.has(d)) list.push({ d, pub: null, draft: e }); });
  list.sort((x, y) => (y.draft || y.pub).created_at - (x.draft || x.pub).created_at);
  data.articles = list;
  data.notes = mine.filter(e => e.kind === 1 && !deleted.has(e)).sort((x, y) => y.created_at - x.created_at);
  // Todas las versiones de cada artículo (las interacciones pueden señalar una versión antigua).
  mine.filter(e => e.kind === 30023).forEach(e => data.titles.set(e.id, tagv(e, 'title')));
  X.msg('');
  // Contadores de los artículos publicados (también para Estadísticas).
  const posts = list.filter(x => x.pub).map(x => ({ id: x.pub.id, coord: `30023:${X.pk}:${x.d}` }));
  if (posts.length) {
    profilesFor([X.pk]).then(() => Mado.zapSigner(data.profiles[X.pk]))
      .then(zapSigner => Mado.fetchInteractions(cfg().relays, posts, { reactions: true, replies: true, zaps: true, zapSigner }, cfg().advanced.timeoutMs))
      .then(r => { list.forEach(x => { if (x.pub && r[x.pub.id]) data.stats[x.d] = r[x.pub.id]; }); if (tab === 'list' || tab === 'stats') render(); }).catch(() => {});
  }
}

async function profilesFor(keys) {
  const want = [...new Set(keys)].filter(k => !data.profiles[k]).slice(0, 200);
  if (!want.length) return;
  try {
    const metas = await Mado.query(cfg().relays, { kinds: [0], authors: want }, { timeout: cfg().advanced.timeoutMs });
    metas.sort((x, y) => x.created_at - y.created_at).forEach(m => { try { data.profiles[m.pubkey] = JSON.parse(m.content); } catch {} });
  } catch {}
  want.forEach(k => { if (!data.profiles[k]) data.profiles[k] = {}; });
}
const nameOf = k => { const p = data.profiles[k] || {}; return p.display_name || p.name || Mado.hexToNpub(k).slice(0, 14) + '…'; };

/* ---------- Estructura ---------- */
AU.open = async ctx => {
  X = ctx;
  root = $('#author');
  root.innerHTML = `<nav class="tabs" role="tablist" id="atabs">
      ${['list', 'write', 'note', 'activity', 'stats'].map(t => `<button type="button" role="tab" data-atab="${t}">${a({ list: 'auArticles', write: 'auWrite', note: 'auNote', activity: 'auActivity', stats: 'auStats' }[t])}</button>`).join('')}
    </nav><div id="apanel"></div>`;
  $$('[data-atab]', root).forEach(b => { b.onclick = () => go(b.dataset.atab); });
  if (!data.loaded) { data.loaded = true; await load(); }
  go(Mado.store.get('mado-author-tab') || 'list');
};
AU.texts = () => { if (root && X) AU.open(X); };
function go(t) {
  tab = t; Mado.store.set('mado-author-tab', t);
  $$('[data-atab]', root).forEach(b => b.setAttribute('aria-selected', String(b.dataset.atab === t)));
  render();
}
function render() {
  const p = $('#apanel', root); if (!p) return;
  if (tab !== 'write') { document.body.classList.remove('ed-open'); if (edObs) { edObs.disconnect(); edObs = null; } }
  ({ list: renderList, write: renderWrite, note: renderNote, activity: renderActivity, stats: renderStats })[tab](p);
}
const dateOf = e => Mado.fmtDate(+tagv(e, 'published_at') || e.created_at, 'short', X.lang());
const counts = d => { const s = data.stats[d]; return s ? `<span class="au-counts">♥ ${s.reactions} · 💬 ${s.replies.length} · ⚡ ${Mado.fmtCount(s.sats, X.lang())}</span>` : ''; };

/* ---------- Artículos ---------- */
function renderList(p) {
  const L = data.articles;
  p.innerHTML = `<section class="panel"><div class="au-row"><button type="button" class="primary" id="au-new">${a('auNew')}</button><button type="button" id="au-reload">${a('auReload')}</button></div>
    ${L.length ? `<ul class="au-list">${L.map(x => {
      const e = x.draft || x.pub;
      return `<li><div class="au-main"><b>${esc(tagv(e, 'title') || a('auUntitled'))}</b>
        <span class="au-meta">${x.pub ? `<span class="chip ok">${a('auPublished')}</span>` : ''}${x.draft ? `<span class="chip">${a('auDraft')}</span>` : ''} ${dateOf(e)} ${x.pub ? counts(x.d) : ''}</span></div>
        <div class="au-acts"><button type="button" data-edit="${esc(x.d)}">${a('auEdit')}</button>${x.pub ? `<a class="btn" href="${esc(X.BLOG || X.SITE)}#/post/${encodeURIComponent(x.d)}" target="_blank" rel="noopener">${a('auView')}</a>` : ''}
          ${x.pub && x.draft ? `<button type="button" class="linkish" data-del="${esc(x.d)}" data-what="draft">${a('auDelDraft')}</button>` : ''}
          <button type="button" class="linkish danger" data-del="${esc(x.d)}" data-what="${x.pub ? 'article' : 'draft'}">${a('auDelete')}</button></div></li>`;
    }).join('')}</ul>` : `<p class="hint">${a('auEmpty')}</p>`}</section>`;
  $('#au-new', p).onclick = () => { edit(null); };
  $('#au-reload', p).onclick = async () => { await load(); render(); };
  $$('[data-edit]', p).forEach(b => { b.onclick = () => edit(b.dataset.edit); });
  $$('[data-del]', p).forEach(b => { b.onclick = () => remove(b.dataset.del, b.dataset.what); });
}

/* ---------- Borrar (NIP-09, kind 5) ---------- */
// Borrado de un artículo (con sus borradores) o solo de su borrador. Lleva `e` (la versión
// conocida) y `a` (todas las versiones hasta ahora), como pide NIP-09 para eventos sustituibles.
function tmplDelete(x, what) {
  const tags = [], kinds = new Set();
  const add = (kind, e) => { tags.push(['a', `${kind}:${X.pk}:${x.d}`]); if (e) tags.push(['e', e.id]); kinds.add(kind); };
  if (what === 'article') add(30023, x.pub);
  if (x.draft || x.oldDraft || what === 'draft') add(30024, x.draft || x.oldDraft);
  kinds.forEach(k => tags.push(['k', String(k)]));
  return { kind: 5, created_at: now(), content: '', tags };
}
async function remove(d, what) {
  const x = data.articles.find(y => y.d === d); if (!x) return;
  const title = tagv(x.draft || x.pub, 'title') || a('auUntitled');
  if (!confirm(what === 'article' ? a('auDelConfirm', title) : a('auDelDraftConfirm', title))) return;
  try { finishDelete(await signPublish('delete', tmplDelete(x, what), { d, what }), d, what); } catch (e) { fail(e); }
}
function finishDelete(r, d, what) {
  const x = data.articles.find(y => y.d === d);
  if (x) {
    x.draft = null; x.oldDraft = null;
    if (what === 'article' || !x.pub) data.articles = data.articles.filter(y => y !== x);
  }
  if (ed && ed.d === d) { ed = null; Mado.store.del(LOCAL()); }
  X.msg((what === 'article' ? a('auDeleted') : a('auDraftDeleted')) + ' ' + a('published', r.ok, r.total), 'ok');
  if (tab === 'list') render(); else go('list');
}

/* ---------- Escribir ---------- */
const slugify = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
let ed = null; // { d, isNew, published_at, title, summary, image, tags, content }
function edit(d) {
  const local = Mado.store.get(LOCAL());
  if (d == null) ed = local && local.isNew ? local : { d: '', isNew: true, title: '', summary: '', image: '', tags: '', content: '' };
  else {
    const x = data.articles.find(y => y.d === d); if (!x) return;
    const e = x.draft || x.pub;
    ed = local && local.d === d ? local : {
      d, isNew: !x.pub, published_at: x.pub ? tagv(x.pub, 'published_at') || String(x.pub.created_at) : '',
      title: tagv(e, 'title'), summary: tagv(e, 'summary'), image: tagv(e, 'image'),
      tags: e.tags.filter(t => t[0] === 't').map(t => t[1]).join(', '), content: e.content
    };
  }
  go('write');
}
function tmplArticle(kind) {
  const d = ed.d || slugify(ed.title) || String(now());
  const tags = [['d', d], ['title', ed.title.trim()]];
  if (ed.summary.trim()) tags.push(['summary', ed.summary.trim()]);
  if (ed.image.trim()) tags.push(['image', ed.image.trim()]);
  tags.push(['published_at', ed.published_at || String(now())]);
  [...new Set(ed.tags.split(',').map(t => Mado.normTag(t.replace(/^#/, ''))).filter(Boolean))].forEach(t => tags.push(['t', t]));
  return { kind, created_at: now(), tags, content: ed.content };
}
// Vista previa: el blog (con ?preview) dibuja el artículo con su diseño real.
let pvT;
function pushPreview() {
  clearTimeout(pvT);
  pvT = setTimeout(() => { if (!ed) return; const t = tmplArticle(30023); Mado.store.set('mado-post-preview', { kind: 30023, tags: t.tags, content: t.content }); }, 250);
}
/* ---------- Editor de artículos (0.12) ----------
   A pantalla completa: barra mínima, portada, título grande, resumen y el texto en Markdown con
   barra de formato y menú «/». Los datos del artículo (identificador, etiquetas, imagen) van en el
   panel «Detalles», con la tarjeta de cómo se verá al compartirlo. La vista previa usa el blog. */
const ICO = {
  back: '<path d="M15 18l-6-6 6-6"/>', panel: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M15 4v16"/>',
  img: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  quote: '<path d="M7 7h4v4c0 3-2 5-4 6M14 7h4v4c0 3-2 5-4 6"/>', list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  code: '<path d="m8 8-5 4 5 4M16 8l5 4-5 4"/>', hr: '<path d="M4 12h16"/>', nostr: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8M12 8v8"/>'
};
const ico = n => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[n]}</svg>`;
// Bloques del editor visual: barra flotante (al seleccionar texto, `float`) y menú «/» (`slash`).
const BLOCKS = [
  { k: 'bold', label: 'edBold', tb: '<b>B</b>', float: true, key: 'b' },
  { k: 'italic', label: 'edItalic', tb: '<i>I</i>', float: true, key: 'i' },
  { k: 'link', label: 'edLink', tb: ico('link'), float: true, key: 'k' },
  { k: 'h2', label: 'edH2', tb: 'H2', slash: true, float: true },
  { k: 'h3', label: 'edH3', tb: 'H3', slash: true },
  { k: 'quote', label: 'edQuote', tb: ico('quote'), slash: true, float: true },
  { k: 'list', label: 'edList', tb: ico('list'), slash: true },
  { k: 'image', label: 'edImage', tb: ico('img'), slash: true },
  { k: 'code', label: 'edCode', tb: ico('code'), slash: true, float: true },
  { k: 'hr', label: 'edHr', tb: ico('hr'), slash: true },
  { k: 'nostr', label: 'edNostr', tb: ico('nostr'), slash: true }
];
function renderWrite(p) {
  if (!ed) ed = Mado.store.get(LOCAL()) || { d: '', isNew: true, title: '', summary: '', image: '', tags: '', content: '' };
  const words = s => (s.trim().match(/\S+/g) || []).length;
  const showDetails = Mado.store.get('mado-ed-details') !== false && innerWidth > 1100;
  p.innerHTML = `<section class="ed${showDetails ? ' has-details' : ''}" id="ed">
    <header class="ed-bar">
      <button type="button" class="ed-ic" id="ed-back" title="${a('edBack')}" aria-label="${a('edBack')}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${ICO.back}</svg></button>
      <span class="ed-state"><i class="ed-dot"></i><span id="au-local">${ed.isNew ? a('auDraft') : a('auPublished')}</span></span>
      <p class="ed-msg" id="ed-msg" role="status"></p>
      <span class="ed-sp"></span>
      <span class="ed-count" id="au-words">${a('auWordsN', words(ed.content))}</span>
      <div class="ed-seg" role="tablist"><button type="button" role="tab" aria-selected="true" data-mode="write" title="${a('edWrite')}"><svg class="ed-seg-i" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg><span class="ed-seg-t">${a('edWrite')}</span></button><button type="button" role="tab" aria-selected="false" data-mode="preview" title="${a('auPreview')}"><svg class="ed-seg-i" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg><span class="ed-seg-t">${a('auPreview')}</span></button></div>
      <button type="button" class="ed-ghost ed-focus-btn" id="ed-focus" aria-pressed="false">${a('edFocus')}</button>
      <button type="button" class="ed-ic" id="ed-details-btn" title="${a('edDetails')}" aria-label="${a('edDetails')}" aria-pressed="${showDetails}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${ICO.panel}</svg></button>
      <button type="button" class="ed-ghost" id="au-draft">${a('auSaveDraft')}</button>
      <button type="button" class="primary ed-pub" id="au-publish">${ed.isNew ? a('auPublish') : `<span class="ed-pub-l">${a('auUpdate')}</span><span class="ed-pub-s">${a('auPublish')}</span>`}</button>
    </header>
    <div class="ed-main">
      <div class="ed-doc" id="ed-doc">
        <div class="ed-cover" id="ed-cover"></div>
        <textarea class="ed-title" name="title" rows="1" placeholder="${a('edTitlePh')}" aria-label="${a('auTitle')}">${esc(ed.title)}</textarea>
        <textarea class="ed-sum" name="summary" rows="1" placeholder="${a('edSumPh')}" aria-label="${a('auSummary')}">${esc(ed.summary)}</textarea>
        <div class="ed-bodywrap"><div class="ed-body ed-rich" id="ed-body" contenteditable="true" spellcheck="true" role="textbox" aria-multiline="true" data-ph="${esc(a('edBodyPh'))}" aria-label="${a('auContent')}"></div>
          <div class="ed-float" id="ed-float" role="toolbar" aria-label="${a('auContent')}" hidden>${BLOCKS.filter(b => b.float).map(b => `<button type="button" data-blk="${b.k}" title="${a(b.label)}${b.key ? ' (Ctrl+' + b.key.toUpperCase() + ')' : ''}" aria-label="${a(b.label)}">${b.tb}</button>`).join('')}</div>
          <div class="ed-slash" id="ed-slash" role="listbox" hidden></div></div>
        <p class="ed-hint">${a('edHint')}</p>
        <p class="ed-foot"><button type="button" id="au-discard" class="linkish">${a('auDiscard')}</button></p>
      </div>
      <div class="ed-pv" id="ed-pv" hidden><iframe id="au-frame" title="${a('auPreview')}" src="${esc(X.SITE)}${esc(X.PAGE || 'index.html')}?preview#/preview-post"></iframe></div>
      <aside class="ed-details" aria-label="${a('edDetails')}">
        <h3 class="ed-dh">${a('edDetails')}</h3>
        <label>${a('auSlug')}<input type="text" name="d" value="${esc(ed.d)}" placeholder="${esc(slugify(ed.title) || 'mi-articulo')}" ${ed.isNew ? '' : 'readonly'}><small>${a('auSlugH')}</small></label>
        <label>${a('auTags')}<input type="text" name="tags" value="${esc(ed.tags)}"><small>${a('auTagsH')}</small></label>
        <label>${a('auImage')}<input type="url" name="image" value="${esc(ed.image)}" placeholder="https://…"></label>
        <div class="ed-share"><span class="ed-sl">${a('edShare')}</span><div class="ed-card" id="ed-card"></div></div>
        <button type="button" class="ed-ghost ed-draft2" id="au-draft2">${a('auSaveDraft')}</button>
      </aside>
    </div>
  </section>`;
  document.body.classList.add('ed-open');
  const f = n => $(`[name=${n}]`, p), body = $('#ed-body', p);
  const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
  const host = (() => { try { return new URL(X.SITE_HREF).host; } catch { return ''; } })();
  const paintCover = () => {
    const c = $('#ed-cover', p);
    c.innerHTML = ed.image ? `<img src="${esc(ed.image)}" alt=""><button type="button" class="ed-cover-x" id="ed-cover-x">${a('edCoverDel')}</button>`
      : `<button type="button" class="ed-cover-add" id="ed-cover-add">${ico('img')}<span>${a('edCover')}</span></button>`;
    c.classList.toggle('has-img', !!ed.image);
    const add = $('#ed-cover-add', p), del = $('#ed-cover-x', p);
    if (add) add.onclick = () => { const u = prompt(a('edCoverH'), 'https://'); if (u && /^https?:\/\/\S+$/.test(u.trim())) { f('image').value = u.trim(); sync(); } };
    if (del) del.onclick = () => { f('image').value = ''; sync(); };
  };
  const paintCard = () => {
    const sum = ed.summary || Mado.stripMd(ed.content).slice(0, 140);
    $('#ed-card', p).innerHTML = `${ed.image ? `<img src="${esc(ed.image)}" alt="">` : '<span class="ed-card-g"></span>'}<span class="ed-card-b"><small>${esc(host)}</small><b>${esc(ed.title || a('edTitlePh'))}</b><span>${esc(sum)}</span></span>`;
  };
  let lastImg = ed.image;
  const sync = () => {
    ['title', 'summary', 'image', 'tags'].forEach(n => { ed[n] = f(n).value; });
    ed.content = MadoMd.toMd(body);
    if (ed.isNew) ed.d = slugify(f('d').value) || '';
    f('d').placeholder = slugify(ed.title) || 'mi-articulo';
    const w = words(ed.content);
    $('#au-words', p).textContent = `${a('auWordsN', w)} · ${a('edMin', Math.max(1, Math.round(w / 220)))}`;
    Mado.store.set(LOCAL(), ed); $('#au-local', p).textContent = a('auLocal');
    if (ed.image !== lastImg) { lastImg = ed.image; paintCover(); }
    paintCard(); pushPreview();
  };
  $$('input, textarea', p).forEach(el => { el.addEventListener('input', () => { if (el.tagName === 'TEXTAREA') grow(el); sync(); }); });
  // Título y resumen: Intro pasa al campo siguiente.
  [['title', () => f('summary')], ['summary', () => body]].forEach(([x, y]) => f(x).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); y().focus(); } }));
  paintCover(); paintCard(); pushPreview();
  requestAnimationFrame(() => { ['title', 'summary'].forEach(n => grow(f(n))); $('#au-words', p).textContent = `${a('auWordsN', words(ed.content))} · ${a('edMin', Math.max(1, Math.round(words(ed.content) / 220)))}`; if (!ed.title) f('title').focus(); });

  /* Editor visual (MAD-010): se escribe tal como se verá; lo que se guarda es Markdown (MadoMd.toMd).
     Intro = párrafo nuevo; Mayús+Intro = salto de línea. Al empezar una línea: «## », «### », «> »,
     «- », «1. », «---» y «```» se convierten en su bloque; «/» abre el menú de bloques. */
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch {}
  body.innerHTML = MadoMd.toHtml(ed.content);
  if (ed.content && MadoMd.unsupported(ed.content)) setTimeout(() => X.msg(a('edUnsupported')), 0);
  const fixEmpty = () => {
    if (!body.firstElementChild || ![...body.childNodes].some(n => n.nodeType === 1 || n.nodeValue.trim())) body.innerHTML = '<p><br></p>';
    const empty = !body.textContent.trim() && !body.querySelector('img, hr') && body.children.length <= 1 && (!body.firstElementChild || body.firstElementChild.nodeName === 'P');
    body.classList.toggle('is-empty', empty);
  };
  fixEmpty();
  const blockOf = n => { while (n && n.parentNode !== body) n = n.parentNode; return n; };
  const curBlock = () => {
    const s = getSelection(); if (!s.rangeCount) return null;
    let n = s.anchorNode; if (!body.contains(n)) return null;
    if (n === body) n = body.childNodes[Math.min(s.anchorOffset, body.childNodes.length - 1)];
    return blockOf(n);
  };
  const caretTo = (el, end) => { const r = document.createRange(); r.selectNodeContents(el); r.collapse(!end); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
  const changed = () => { fixEmpty(); sync(); };
  let bodyT;
  body.addEventListener('input', () => { clearTimeout(bodyT); bodyT = setTimeout(changed, 120); });
  // Cambia el tipo de un bloque de texto (párrafo ⇄ título, cita, código). Si ya lo es, vuelve a párrafo.
  const swap = (n, tag) => {
    if (!n || n.nodeType !== 1 || !/^(P|H[1-6]|BLOCKQUOTE|PRE|DIV)$/.test(n.nodeName)) { document.execCommand('formatBlock', false, tag); return null; }
    if (n.nodeName === tag.toUpperCase()) tag = 'p';
    const e = document.createElement(tag);
    if (tag === 'pre' || n.nodeName === 'PRE') e.textContent = n.innerText.replace(/\n$/, '');
    else if (n.nodeName === 'BLOCKQUOTE' && n.querySelector('p')) e.innerHTML = [...n.childNodes].map(c => c.nodeType === 1 && c.nodeName === 'P' ? c.innerHTML : (c.nodeType === 1 ? c.outerHTML : esc(c.nodeValue))).join('<br>');
    else while (n.firstChild) e.appendChild(n.firstChild);
    if (!e.textContent && !e.querySelector('img')) e.innerHTML = '<br>';
    n.replaceWith(e); caretTo(e, true); return e;
  };
  // Mete un bloque nuevo (imagen, separador) donde está el cursor y deja un párrafo vacío detrás.
  const putBlock = el => {
    const n = curBlock(), after = document.createElement('p'); after.innerHTML = '<br>';
    if (n && n.nodeName === 'P' && !n.textContent.trim() && !n.querySelector('img')) n.replaceWith(el);
    else if (n) n.after(el); else body.appendChild(el);
    el.after(after); caretTo(after);
  };
  const ask = (k, def) => { const u = prompt(a(k), def); return u && u.trim() && u.trim() !== def ? u.trim() : ''; };
  let saved = null; // selección guardada mientras se pregunta algo
  const keep = () => { const s = getSelection(); saved = s.rangeCount && body.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null; };
  const restore = () => { body.focus(); if (saved) { const s = getSelection(); s.removeAllRanges(); s.addRange(saved); } };
  const apply = blk => {
    const k = blk.k;
    if (k === 'link' || k === 'image' || k === 'nostr') keep();
    body.focus();
    if (k === 'bold' || k === 'italic') document.execCommand(k);
    else if (k === 'link') {
      const u = ask('edLinkPh', 'https://'); restore(); if (!u) return;
      if (!/^(https?:\/\/|mailto:|nostr:)\S+$/.test(u)) return X.msg(a('edLinkPh'), 'err');
      if (saved && !saved.collapsed) document.execCommand('createLink', false, u);
      else document.execCommand('insertHTML', false, `<a href="${esc(u)}">${esc(u)}</a>&nbsp;`);
    }
    else if (k === 'h2' || k === 'h3') swap(curBlock(), k);
    else if (k === 'quote') swap(curBlock(), 'blockquote');
    else if (k === 'code') {
      // Con texto seleccionado dentro de una línea: código en línea; si no, bloque de código.
      const s = getSelection(), t = s.toString();
      if (t && !t.includes('\n')) document.execCommand('insertHTML', false, `<code>${esc(t)}</code>&#8203;`);
      else swap(curBlock(), 'pre');
    }
    else if (k === 'list') { const n = curBlock(); if (n && n.nodeName !== 'P' && n.nodeName !== 'UL' && n.nodeName !== 'OL') swap(n, 'p'); document.execCommand('insertUnorderedList'); }
    else if (k === 'hr') putBlock(document.createElement('hr'));
    else if (k === 'image') {
      const u = ask('edImagePh', 'https://'); restore(); if (!u) return;
      if (!/^https?:\/\/\S+$/.test(u)) return X.msg(a('edImagePh'), 'err');
      const fig = document.createElement('p'); fig.innerHTML = `<img src="${esc(u)}" alt="">`; putBlock(fig);
    }
    else if (k === 'nostr') {
      const u = ask('edNostrPh', ''); restore(); if (!u) return;
      document.execCommand('insertText', false, 'nostr:' + u.replace(/^nostr:/, ''));
    }
    changed();
  };
  $$('[data-blk]', p).forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => { apply(BLOCKS.find(x => x.k === b.dataset.blk)); hideFloat(); }; });

  /* Barra flotante al seleccionar texto */
  const wrapEl = $('.ed-bodywrap', p), fl = $('#ed-float', p);
  const hideFloat = () => { fl.hidden = true; };
  const onSel = () => {
    if (!document.body.contains(body)) { document.removeEventListener('selectionchange', onSel); return; }
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed || !body.contains(s.anchorNode) || !body.contains(s.focusNode)) return hideFloat();
    const r = s.getRangeAt(0).getBoundingClientRect(), w = wrapEl.getBoundingClientRect();
    if (!r.width && !r.height) return hideFloat();
    fl.hidden = false;
    const fw = fl.offsetWidth;
    fl.style.left = Math.max(0, Math.min(w.width - fw, r.left - w.left + r.width / 2 - fw / 2)) + 'px';
    fl.style.top = Math.max(-8, r.top - w.top - fl.offsetHeight - 8) + 'px';
  };
  document.addEventListener('selectionchange', onSel);
  body.addEventListener('blur', () => setTimeout(() => { if (!body.contains(document.activeElement)) hideFloat(); }, 150));

  /* Menú «/» al empezar una línea */
  const menu = $('#ed-slash', p), items = BLOCKS.filter(b => b.slash);
  let slash = null; // { n, q, i }
  const norm = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const list = () => { const q = norm(slash.q || ''); return items.filter(b => !q || b.k.startsWith(q) || norm(a(b.label)).split(/[\s/-]+/).some(w => w.startsWith(q))); };
  const closeSlash = () => { slash = null; menu.hidden = true; };
  const drawSlash = () => {
    const L = list(); if (!L.length) return closeSlash();
    slash.i = Math.min(slash.i, L.length - 1);
    menu.innerHTML = `<p class="ed-slash-h">${a('edSlashH')}</p>` + L.map((b, i) => `<button type="button" role="option" data-sk="${b.k}"${i === slash.i ? ' aria-selected="true"' : ''}><span class="ed-si">${b.tb}</span>${a(b.label)}</button>`).join('');
    const r = slash.n.getBoundingClientRect(), w = wrapEl.getBoundingClientRect();
    menu.style.left = Math.max(0, Math.min(r.left - w.left, w.width - 260)) + 'px'; menu.style.top = (r.bottom - w.top + 6) + 'px'; menu.hidden = false;
    $$('[data-sk]', menu).forEach(btn => { btn.onmousedown = e => e.preventDefault(); btn.onclick = () => pick(BLOCKS.find(x => x.k === btn.dataset.sk)); });
  };
  const pick = blk => { const n = slash.n; closeSlash(); n.innerHTML = '<br>'; caretTo(n); apply(blk); };

  /* Atajos al empezar una línea */
  const SHORT = [[/^###[ \u00a0]$/, 'h3'], [/^##[ \u00a0]$/, 'h2'], [/^>[ \u00a0]$/, 'blockquote'], [/^[-*][ \u00a0]$/, 'ul'], [/^1[.)][ \u00a0]$/, 'ol'], [/^---$/, 'hr'], [/^```$/, 'pre']];
  body.addEventListener('input', () => {
    const n = curBlock();
    if (!n || n.nodeName !== 'P') return closeSlash();
    const t = n.textContent;
    const hit = !n.querySelector('img') && SHORT.find(([re]) => re.test(t));
    if (hit) {
      closeSlash(); n.innerHTML = '<br>'; caretTo(n);
      const tag = hit[1];
      if (tag === 'ul' || tag === 'ol') { const l = document.createElement(tag); l.innerHTML = '<li><br></li>'; n.replaceWith(l); caretTo(l.firstChild); }
      else if (tag === 'hr') putBlock(document.createElement('hr'));
      else swap(n, tag);
      changed(); return;
    }
    if (t === '/') { slash = { n, q: '', i: 0 }; drawSlash(); }
    else if (slash && slash.n === n && /^\/\S*$/.test(t)) { slash.q = t.slice(1); drawSlash(); }
    else closeSlash();
  });
  body.addEventListener('keydown', e => {
    if (slash) {
      const L = list();
      if (e.key === 'ArrowDown') { e.preventDefault(); slash.i = (slash.i + 1) % L.length; return drawSlash(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); slash.i = (slash.i - 1 + L.length) % L.length; return drawSlash(); }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); return pick(L[slash.i]); }
      if (e.key === 'Escape') { e.preventDefault(); return closeSlash(); }
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      const blk = BLOCKS.find(x => x.key === e.key.toLowerCase());
      if (blk) { e.preventDefault(); apply(blk); }
      return;
    }
    if (e.key !== 'Enter' || e.isComposing) return;
    const n = curBlock();
    if (e.shiftKey) {
      // Mayús+Intro: salto de línea dentro del mismo párrafo.
      e.preventDefault();
      if (n && n.nodeName === 'PRE') document.execCommand('insertText', false, '\n');
      else document.execCommand('insertLineBreak');
      return;
    }
    if (n && n.nodeName === 'PRE') {
      // En un bloque de código, Intro es una línea más; con la última línea vacía, sale del bloque.
      e.preventDefault();
      const s = getSelection(), r = document.createRange(); r.selectNodeContents(n); r.setEnd(s.anchorNode, s.anchorOffset);
      const before = r.toString(), all = n.textContent;
      if (before.length === all.length && /\n$/.test(all)) {
        n.textContent = all.replace(/\n+$/, ''); const q = document.createElement('p'); q.innerHTML = '<br>'; n.after(q); caretTo(q);
      } else document.execCommand('insertText', false, '\n');
      changed(); return;
    }
    if (n && /^(H[1-6]|BLOCKQUOTE)$/.test(n.nodeName)) {
      // Al final de un título o de una cita, Intro abre un párrafo (no otro título ni otra cita).
      const s = getSelection(), r = document.createRange(); r.selectNodeContents(n); r.setStart(s.focusNode, s.focusOffset);
      if (!r.toString().length) { e.preventDefault(); const q = document.createElement('p'); q.innerHTML = '<br>'; n.after(q); caretTo(q); changed(); }
    }
  });
  // Pegar: como texto. Si trae varias líneas, se lee como Markdown (así se puede pegar un artículo).
  body.addEventListener('paste', e => {
    const t = (e.clipboardData || window.clipboardData).getData('text/plain'); if (t == null) return;
    e.preventDefault();
    if (/\n/.test(t.trim())) document.execCommand('insertHTML', false, MadoMd.toHtml(t));
    else document.execCommand('insertText', false, t);
    changed();
  });
  body.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) e.preventDefault(); });

  /* Modo foco: solo el texto; la barra se atenúa y se ocultan los detalles. */
  $('#ed-focus', p).onclick = () => {
    const on = !$('#ed', p).classList.contains('focus');
    $('#ed', p).classList.toggle('focus', on); $('#ed-focus', p).setAttribute('aria-pressed', String(on));
    if (on) body.focus();
  };

  /* Barra superior */
  const setMode = m => {
    $$('[data-mode]', p).forEach(b => b.setAttribute('aria-selected', String(b.dataset.mode === m)));
    $('#ed-doc', p).hidden = m !== 'write'; $('#ed-pv', p).hidden = m !== 'preview';
  };
  $$('[data-mode]', p).forEach(b => { b.onclick = () => setMode(b.dataset.mode); });
  $('#ed-details-btn', p).onclick = () => {
    const on = !$('#ed', p).classList.contains('has-details');
    $('#ed', p).classList.toggle('has-details', on); $('#ed-details-btn', p).setAttribute('aria-pressed', String(on));
    Mado.store.set('mado-ed-details', on);
  };
  $('#ed-back', p).onclick = () => go('list');
  // Los avisos de la página se ven también dentro del editor.
  const src = document.getElementById('msg'), dst = $('#ed-msg', p);
  if (src && dst) {
    const copy = () => { dst.textContent = src.textContent; dst.className = 'ed-msg ' + [...src.classList].filter(c => c !== 'msg').join(' '); };
    copy(); if (edObs) edObs.disconnect(); edObs = new MutationObserver(copy); edObs.observe(src, { childList: true, characterData: true, subtree: true, attributes: true });
  }
  $('#au-discard', p).onclick = () => { if (!confirm(a('auDiscardConfirm'))) return; Mado.store.del(LOCAL()); ed = null; go('list'); };
  const check = () => { if (!ed.title.trim()) { X.msg(a('auNeedTitle'), 'err'); return false; } if (!ed.content.trim()) { X.msg(a('auNeedContent'), 'err'); return false; } return true; };
  $('#au-draft2', p).onclick = () => $('#au-draft', p).click(); // en el móvil, «Guardar borrador» va en Detalles
  $('#au-draft', p).onclick = async () => { sync(); if (!check()) return; try { await finishArticle(await signPublish('draft', tmplArticle(30024)), 'draft'); } catch (e) { fail(e); } };
  $('#au-publish', p).onclick = async () => { sync(); if (!check()) return; try { await finishArticle(await signPublish('publish', tmplArticle(30023)), 'publish'); } catch (e) { fail(e); } };
}
let edObs = null;
async function finishArticle(r, act) {
  clearTimeout(pvT); Mado.store.del(LOCAL());
  data.titles.set(r.ev.id, tagv(r.ev, 'title'));
  const d = tagv(r.ev, 'd');
  X.msg(act === 'draft' ? a('auDraftSaved') : a('auPublishedOk') + ' ' + a('published', r.ok, r.total), 'ok');
  // Se refleja ya en la lista (los relays pueden tardar en devolverlo).
  let x = data.articles.find(y => y.d === d);
  if (!x) { x = { d, pub: null, draft: null }; data.articles.unshift(x); }
  const hadDraft = act === 'publish' && (x.draft || x.oldDraft);
  if (act === 'draft') x.draft = r.ev; else { x.pub = r.ev; x.draft = null; x.oldDraft = null; }
  ed = act === 'draft' ? { ...ed, d, isNew: !x.pub } : null;
  if (act === 'publish') go('list');
  // Al publicar, se borra su borrador (kind 5 del 30024 con el mismo identificador).
  if (hadDraft) await dropDraft(d, hadDraft);
}
async function dropDraft(d, draft) {
  const tmpl = { kind: 5, created_at: now(), content: '', tags: [['a', `30024:${X.pk}:${d}`], ['e', draft.id], ['k', '30024']] };
  try { await signPublish('dropdraft', tmpl, { d }); } catch (e) { fail(e); }
}

/* ---------- Notas ---------- */
function renderNote(p) {
  p.innerHTML = `<section class="panel">
    <label>${a('auNote')}<textarea id="au-note" rows="5" placeholder="${a('auNotePh')}"></textarea></label>
    <div class="au-row"><button type="button" class="primary" id="au-note-pub">${a('auNotePublish')}</button></div>
    <h3>${a('auRecentNotes')}</h3>
    ${data.notes.length ? `<ul class="au-list">${data.notes.slice(0, 10).map(e => `<li><div class="au-main"><span class="au-text">${esc(e.content.slice(0, 280))}</span><span class="au-meta">${dateOf(e)}</span></div>
      <div class="au-acts"><a class="btn" href="${esc(X.BLOG || X.SITE)}#/post/${e.id}" target="_blank" rel="noopener">${a('auView')}</a></div></li>`).join('')}</ul>` : `<p class="hint">${a('auEmpty')}</p>`}
  </section>`;
  const ta = $('#au-note', p);
  ta.value = Mado.store.get(LOCAL() + ':note') || '';
  ta.oninput = () => Mado.store.set(LOCAL() + ':note', ta.value);
  $('#au-note-pub', p).onclick = async () => {
    const text = ta.value.trim(); if (!text) return X.msg(a('auNeedContent'), 'err');
    const tags = [...new Set([...text.matchAll(/(?:^|\s)#([\p{L}\p{N}_]+)/gu)].map(m => Mado.normTag(m[1])))].map(t => ['t', t]);
    try {
      const r = await signPublish('note', { kind: 1, created_at: now(), tags, content: text });
      Mado.store.del(LOCAL() + ':note'); data.notes.unshift(r.ev);
      X.msg(a('auNoteOk') + ' ' + a('published', r.ok, r.total), 'ok'); render();
    } catch (e) { fail(e); }
  };
}

/* ---------- Actividad: comentarios, menciones y zaps ---------- */
let filter = 'all';
async function loadActivity() {
  const pk = X.pk;
  const ev = await Mado.query(cfg().relays, [{ kinds: [1, 1111], '#p': [pk], limit: 200 }, { kinds: [9735], '#p': [pk], limit: 100 }], { timeout: cfg().advanced.timeoutMs });
  // Zaps: solo los recibos que firma el servidor Lightning del autor (MAD-015).
  await profilesFor([pk]); const zapSigner = await Mado.zapSigner(data.profiles[pk]);
  const mineIds = new Map(), coords = new Map();
  data.titles.forEach((t, id) => mineIds.set(id, t));
  data.articles.forEach(x => { if (x.pub) { mineIds.set(x.pub.id, tagv(x.pub, 'title')); coords.set(`30023:${pk}:${x.d}`, tagv(x.pub, 'title')); } });
  data.notes.forEach(e => mineIds.set(e.id, e.content.slice(0, 60)));
  const items = [];
  for (const e of ev) {
    if (e.pubkey === pk) continue;
    if (e.kind === 9735) {
      if (!zapSigner || e.pubkey !== zapSigner) continue;
      let req = {}; try { req = JSON.parse(tagv(e, 'description') || '{}'); } catch {}
      const on = (e.tags.find(t => t[0] === 'a' && coords.has(t[1])) || [])[1], onId = (e.tags.find(t => t[0] === 'e' && mineIds.has(t[1])) || [])[1];
      items.push({ type: 'zap', e, who: req.pubkey || e.pubkey, sats: Mado.zapSats(e), text: req.content || '', on: on ? coords.get(on) : onId ? mineIds.get(onId) : '', at: e.created_at });
      continue;
    }
    const refA = e.tags.find(t => (t[0] === 'a' || t[0] === 'A') && coords.has(t[1]));
    const refE = e.tags.find(t => (t[0] === 'e' || t[0] === 'E') && mineIds.has(t[1]));
    const isComment = e.kind === 1111 || !!refA || (!!refE && refE[3] !== 'mention');
    items.push({ type: isComment ? 'comment' : 'mention', e, who: e.pubkey, text: e.content, on: refA ? coords.get(refA[1]) : refE ? mineIds.get(refE[1]) : '', at: e.created_at });
  }
  items.sort((x, y) => y.at - x.at);
  data.activity = items;
  await profilesFor(items.map(i => i.who));
}
// Respuesta a un comentario o mención (NIP-22 si es un comentario kind 1111; si no, NIP-10).
function tmplReply(e, text) {
  if (e.kind === 1111) {
    const tags = e.tags.filter(t => ['A', 'E', 'I', 'K', 'P'].includes(t[0]));
    tags.push(['e', e.id, '', e.pubkey], ['k', '1111'], ['p', e.pubkey]);
    return { kind: 1111, created_at: now(), content: text, tags };
  }
  const rootTag = e.tags.find(t => t[0] === 'e' && t[3] === 'root');
  const tags = [];
  if (rootTag) tags.push(rootTag[4] ? ['e', rootTag[1], rootTag[2] || '', 'root', rootTag[4]] : ['e', rootTag[1], rootTag[2] || '', 'root']);
  else tags.push(['e', e.id, '', 'root', e.pubkey]);
  if (rootTag) tags.push(['e', e.id, '', 'reply', e.pubkey]);
  e.tags.filter(t => t[0] === 'a').forEach(t => tags.push(['a', t[1]]));
  [...new Set([e.pubkey, ...e.tags.filter(t => t[0] === 'p').map(t => t[1])])].filter(k => k !== X.pk).forEach(k => tags.push(['p', k]));
  return { kind: 1, created_at: now(), content: text, tags };
}
async function renderActivity(p) {
  if (!data.activity) {
    p.innerHTML = `<section class="panel"><p class="hint">${a('auLoading')}</p></section>`;
    try { await loadActivity(); } catch { data.activity = []; }
    if (tab !== 'activity') return;
  }
  const kinds = { comment: a('auComments'), mention: a('auMentions'), zap: a('auZaps') };
  const L = data.activity.filter(i => filter === 'all' || i.type === filter);
  p.innerHTML = `<section class="panel">
    <div class="au-row">${['all', 'comment', 'mention', 'zap'].map(f => `<button type="button" class="chipbtn${filter === f ? ' on' : ''}" data-f="${f}">${f === 'all' ? a('auAll') : kinds[f]} <small>${f === 'all' ? data.activity.length : data.activity.filter(i => i.type === f).length}</small></button>`).join('')}
      <button type="button" id="au-act-reload">${a('auReload')}</button></div>
    ${L.length ? `<ul class="au-list au-activity">${L.slice(0, 150).map((i, n) => {
      const pr = data.profiles[i.who] || {};
      return `<li><img class="au-av" src="${esc(pr.picture || Mado.DEFAULT_AVATAR)}" alt="" loading="lazy" data-fb>
        <div class="au-main"><span class="au-meta"><b>${esc(nameOf(i.who))}</b> <span class="chip${i.type === 'zap' ? ' zap' : ''}">${kinds[i.type]}</span>${i.type === 'zap' ? ` <b>⚡ ${a('auZapN', Mado.fmtCount(i.sats, X.lang()))}</b>` : ''} ${i.on ? esc(a('auOn', i.on)) : ''} · ${Mado.fmtDate(i.at, 'relative', X.lang())}</span>
          ${i.text ? `<span class="au-text">${esc(i.text.slice(0, 600))}</span>` : ''}
          ${i.type !== 'zap' ? `<div class="au-reply" data-n="${n}"><button type="button" class="linkish" data-rep="${n}">${a('auReply')}</button></div>` : ''}</div></li>`;
    }).join('')}</ul>` : `<p class="hint">${a('auNoActivity')}</p>`}
  </section>`;
  $$('img[data-fb]', p).forEach(i => Mado.avatarFallback(i, Mado.DEFAULT_AVATAR));
  $$('[data-f]', p).forEach(b => { b.onclick = () => { filter = b.dataset.f; render(); }; });
  $('#au-act-reload', p).onclick = () => { data.activity = null; render(); };
  $$('[data-rep]', p).forEach(b => {
    b.onclick = () => {
      const i = L[+b.dataset.rep], box = b.parentElement;
      box.innerHTML = `<textarea rows="3" placeholder="${a('auReplyPh')}"></textarea><div class="au-row"><button type="button" class="primary">${a('auSend')}</button></div>`;
      const ta = $('textarea', box); ta.focus();
      $('button', box).onclick = async () => {
        const text = ta.value.trim(); if (!text) return;
        try { const r = await signPublish('reply', tmplReply(i.e, text)); box.innerHTML = `<span class="hint">✓ ${a('auReplied')}</span>`; X.msg(a('auReplied') + ' ' + a('published', r.ok, r.total), 'ok'); }
        catch (e) { fail(e); }
      };
    };
  });
}

/* ---------- Estadísticas ---------- */
function renderStats(p) {
  const L = data.articles.filter(x => x.pub);
  const row = x => { const s = data.stats[x.d] || { reactions: 0, replies: [], zaps: 0, sats: 0 }; return { t: tagv(x.pub, 'title') || a('auUntitled'), d: x.d, r: s.reactions, c: s.replies.length, z: s.zaps, s: s.sats }; };
  const rows = L.map(row), tot = rows.reduce((o, r) => ({ r: o.r + r.r, c: o.c + r.c, z: o.z + r.z, s: o.s + r.s }), { r: 0, c: 0, z: 0, s: 0 });
  const n = v => Mado.fmtCount(v, X.lang());
  p.innerHTML = `<section class="panel"><p class="hint" style="margin:0">${a('auStatsH')}</p>
    ${rows.length ? `<div class="au-table-wrap"><table class="au-table"><thead><tr><th>${a('auStatsArticle')}</th><th title="${a('ix_reactions')}">♥</th><th title="${a('ix_replies')}">💬</th><th title="${a('ix_zaps')}">⚡</th><th>sats</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td><a href="${esc(X.BLOG || X.SITE)}#/post/${encodeURIComponent(r.d)}" target="_blank" rel="noopener">${esc(r.t)}</a></td><td>${n(r.r)}</td><td>${n(r.c)}</td><td>${n(r.z)}</td><td>${n(r.s)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>${a('auTotal')}</td><td>${n(tot.r)}</td><td>${n(tot.c)}</td><td>${n(tot.z)}</td><td>${n(tot.s)}</td></tr></tfoot></table></div>` : `<p class="hint">${a('auEmpty')}</p>`}
  </section>`;
}

/* ---------- Volver de Amber ---------- */
AU.resume = async (ctx, op) => {
  if (!root || !X) await AU.open(ctx);
  try {
    if (op.act === 'draft' || op.act === 'publish') { ed = ed || Mado.store.get(LOCAL()); await finishArticle(await signPublish(op.act, op.tmpl), op.act); }
    else if (op.act === 'note') { const r = await signPublish('note', op.tmpl); Mado.store.del(LOCAL() + ':note'); data.notes.unshift(r.ev); X.msg(a('auNoteOk'), 'ok'); go('note'); }
    else if (op.act === 'delete') finishDelete(await signPublish('delete', op.tmpl), op.extra.d, op.extra.what);
    else if (op.act === 'dropdraft') await signPublish('dropdraft', op.tmpl);
    else if (op.act === 'reply') { const r = await signPublish('reply', op.tmpl); X.msg(a('auReplied') + ' ' + a('published', r.ok, r.total), 'ok'); }
  } catch (e) { fail(e); }
};
})();
