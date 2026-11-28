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
  X.msg(e && e.code === 'publish' ? a('publishFail') : a('signErr') + (e && e.message && !/^(signer|publish)$/.test(e.message) ? ' ' + e.message : ''), 'err');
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
    Mado.fetchInteractions(cfg().relays, posts, { reactions: true, replies: true, zaps: true }, cfg().advanced.timeoutMs)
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
        <div class="au-acts"><button type="button" data-edit="${esc(x.d)}">${a('auEdit')}</button>${x.pub ? `<a class="btn" href="${esc(X.SITE)}#/post/${encodeURIComponent(x.d)}" target="_blank" rel="noopener">${a('auView')}</a>` : ''}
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
function renderWrite(p) {
  if (!ed) ed = Mado.store.get(LOCAL()) || { d: '', isNew: true, title: '', summary: '', image: '', tags: '', content: '' };
  const words = s => (s.trim().match(/\S+/g) || []).length;
  p.innerHTML = `<section class="panel au-write">
    <div class="au-editor">
      <label>${a('auTitle')}<input type="text" name="title" value="${esc(ed.title)}"></label>
      <label>${a('auSlug')} <small>${a('auSlugH')}</small><input type="text" name="d" value="${esc(ed.d)}" placeholder="${esc(slugify(ed.title) || 'mi-articulo')}" ${ed.isNew ? '' : 'readonly'}></label>
      <label>${a('auSummary')}<input type="text" name="summary" value="${esc(ed.summary)}"></label>
      <div class="grid"><label>${a('auImage')}<input type="url" name="image" value="${esc(ed.image)}" placeholder="https://…"></label>
      <label>${a('auTags')} <small>${a('auTagsH')}</small><input type="text" name="tags" value="${esc(ed.tags)}"></label></div>
      <label>${a('auContent')} <small id="au-words">${a('auWordsN', words(ed.content))}</small><textarea name="content" rows="18" spellcheck="true">${esc(ed.content)}</textarea></label>
      <div class="au-row">
        <button type="button" class="primary" id="au-publish">${ed.isNew ? a('auPublish') : a('auUpdate')}</button>
        <button type="button" id="au-draft">${a('auSaveDraft')}</button>
        <button type="button" id="au-pv-toggle" class="au-pv-toggle">${a('auPreview')}</button>
        <button type="button" id="au-discard" class="linkish">${a('auDiscard')}</button>
      </div>
      <p class="hint" id="au-local"></p>
    </div>
    <div class="au-preview"><iframe id="au-frame" title="${a('auPreview')}" src="${esc(X.SITE)}index.html?preview#/preview-post"></iframe></div>
  </section>`;
  const f = n => $(`[name=${n}]`, p);
  const sync = () => {
    ['title', 'summary', 'image', 'tags', 'content'].forEach(n => { ed[n] = f(n).value; });
    if (ed.isNew) ed.d = slugify(f('d').value) || '';
    f('d').placeholder = slugify(ed.title) || 'mi-articulo';
    $('#au-words', p).textContent = a('auWordsN', words(ed.content));
    Mado.store.set(LOCAL(), ed); $('#au-local', p).textContent = a('auLocal');
    pushPreview();
  };
  $$('input, textarea', p).forEach(el => { el.oninput = sync; });
  pushPreview();
  $('#au-pv-toggle', p).onclick = () => p.querySelector('.au-write').classList.toggle('show-pv');
  $('#au-discard', p).onclick = () => { if (!confirm(a('auDiscardConfirm'))) return; Mado.store.del(LOCAL()); ed = null; go('list'); };
  const check = () => { if (!ed.title.trim()) { X.msg(a('auNeedTitle'), 'err'); return false; } if (!ed.content.trim()) { X.msg(a('auNeedContent'), 'err'); return false; } return true; };
  $('#au-draft', p).onclick = async () => { sync(); if (!check()) return; try { await finishArticle(await signPublish('draft', tmplArticle(30024)), 'draft'); } catch (e) { fail(e); } };
  $('#au-publish', p).onclick = async () => { sync(); if (!check()) return; try { await finishArticle(await signPublish('publish', tmplArticle(30023)), 'publish'); } catch (e) { fail(e); } };
}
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
      <div class="au-acts"><a class="btn" href="${esc(X.SITE)}#/post/${e.id}" target="_blank" rel="noopener">${a('auView')}</a></div></li>`).join('')}</ul>` : `<p class="hint">${a('auEmpty')}</p>`}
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
  const mineIds = new Map(), coords = new Map();
  data.titles.forEach((t, id) => mineIds.set(id, t));
  data.articles.forEach(x => { if (x.pub) { mineIds.set(x.pub.id, tagv(x.pub, 'title')); coords.set(`30023:${pk}:${x.d}`, tagv(x.pub, 'title')); } });
  data.notes.forEach(e => mineIds.set(e.id, e.content.slice(0, 60)));
  const items = [];
  for (const e of ev) {
    if (e.pubkey === pk) continue;
    if (e.kind === 9735) {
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
      <tbody>${rows.map(r => `<tr><td><a href="${esc(X.SITE)}#/post/${encodeURIComponent(r.d)}" target="_blank" rel="noopener">${esc(r.t)}</a></td><td>${n(r.r)}</td><td>${n(r.c)}</td><td>${n(r.z)}</td><td>${n(r.s)}</td></tr>`).join('')}</tbody>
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
