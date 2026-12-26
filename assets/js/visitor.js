/* Mado — interactuar desde el blog (visitantes).
   Quien entra con su firmante (extensión NIP-07, Amber o bunker; nunca una nsec) puede reaccionar,
   comentar, responder y hacer zaps sin salir de la web. Cada acción depende de `interactions`.
   Se carga solo cuando alguien la usa (o vuelve de firmar con Amber). Sin sesión, nada cambia.
   Zaps (NIP-57): con WebLN si el navegador lo tiene; si no, factura Lightning con QR. Sin sesión,
   zap anónimo. Si el monedero del autor no admite zaps de Nostr, pago Lightning normal con aviso. */
(function () {
'use strict';
const V = Mado.Visitor = {};
let ctx = null; // { cfg, T, lang, author(): perfil del autor, published(type, data), viewerChanged() }
V.setup = c => { ctx = c; };
V.session = () => Mado.store.get('mado-session');

// Firmante y utilidades (QR, LNURL): se cargan la primera vez.
V.ready = async () => {
  if (!window.MadoNostr) await Mado.loadScript(Mado.url('assets/js/vendor/nostr-signer.js'));
  if (!Mado.Signer) await Mado.loadScript(Mado.url('assets/js/signer.js'));
  if (Mado.Signer) Mado.Signer.amberKinds = [7, 1, 1111, 9734];
  return !!Mado.Signer;
};

/* ---------- Avisos ---------- */
function toast(text, kind = '') {
  let el = document.getElementById('mado-toast');
  if (!el) { el = document.createElement('div'); el.id = 'mado-toast'; el.className = 'mado-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = text; el.className = 'mado-toast is-on ' + kind;
  clearTimeout(el._t); el._t = setTimeout(() => { el.className = 'mado-toast'; }, kind === 'err' ? 6000 : 3500);
}
V.toast = toast;

function sheet(html) {
  const d = document.createElement('dialog');
  d.className = 'mado-sheet'; d.innerHTML = html;
  document.body.appendChild(d);
  d.addEventListener('close', () => setTimeout(() => d.remove(), 50));
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  d.showModal();
  return d;
}
const errText = e => {
  const T = ctx.T, c = (e && (e.code || e.message)) || '';
  if (c === 'nip07') return T.vNoExt;
  if (c === 'nip07-other') return T.vExtOther;
  if (c === 'bunker') return T.vBunkerBad;
  if (c === 'bunker-timeout') return T.vBunkerTimeout;
  return T.vSignErr;
};

/* ---------- Entrar / salir ---------- */
// Pide entrar (si hace falta). Resuelve true con sesión; false si se cancela.
V.login = () => new Promise(async resolve => {
  if (V.session()) return resolve(true);
  if (!(await V.ready())) { toast(ctx.T.vSignErr, 'err'); return resolve(false); }
  const T = ctx.T, S = Mado.Signer;
  const d = sheet(`<form method="dialog" class="mado-sheet-box">
    <h2>${T.vLoginTitle}</h2><p class="mado-sheet-text">${T.vLoginText}</p>
    <button type="button" class="mado-btn mado-primary" data-l="nip07">${T.vExt}</button>
    ${S.isAndroid ? `<button type="button" class="mado-btn" data-l="amber">Amber</button>` : ''}
    <div class="mado-or">${T.vOr}</div>
    <input type="text" name="bunker" placeholder="${T.vBunkerPh}" autocomplete="off" spellcheck="false" aria-label="Bunker">
    <button type="button" class="mado-btn" data-l="bunker">${T.vBunker}</button>
    <p class="mado-sheet-msg" aria-live="polite"></p>
    <p class="mado-sheet-hint">${T.vNever}</p>
    <button value="cancel" class="mado-link">${T.vCancel}</button></form>`);
  const msg = (t, k = '') => { const m = d.querySelector('.mado-sheet-msg'); m.textContent = t; m.className = 'mado-sheet-msg ' + k; };
  let done = false;
  d.addEventListener('close', () => { if (!done) resolve(false); });
  const go = async fn => {
    msg(T.vWait);
    try { await fn(); done = true; d.close(); ctx.viewerChanged(); resolve(true); }
    catch (e) { if (e instanceof S.AmberAway) return; msg(errText(e), 'err'); }
  };
  d.querySelector('[data-l=nip07]').onclick = () => go(() => S.loginNip07());
  const am = d.querySelector('[data-l=amber]');
  if (am) am.onclick = () => { S.setOp({ name: 'blog-login', hash: location.hash }); go(() => S.loginAmber()); };
  const bk = () => go(() => S.loginBunker(d.querySelector('[name=bunker]').value, url => { try { window.open(url, '_blank', 'noopener'); } catch {} msg(T.vBunkerAuth); }));
  d.querySelector('[data-l=bunker]').onclick = bk;
  d.querySelector('[name=bunker]').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); bk(); } };
});
V.logout = async () => { await V.ready(); Mado.Signer.logout(); ctx.viewerChanged(); };

/* ---------- Firmar y publicar ---------- */
const viewer = () => (V.session() || {}).pubkey || '';
// Relays: los de la web, los del autor y los de quien visita (su lista NIP-65), sin repetir.
async function relaysFor() {
  const me = viewer(), key = 'mado-relays:' + me, author = Mado.npubToHex(ctx.cfg.author.npub);
  let mine = (Mado.store.get(key) || {}).data;
  if (!mine && me) {
    try {
      const ev = (await Mado.query(ctx.cfg.relays, { kinds: [10002], authors: [me], limit: 2 }, { timeout: 3000 })).filter(e => e.pubkey === me).sort((a, b) => b.created_at - a.created_at)[0];
      mine = ev ? ev.tags.filter(t => t[0] === 'r' && /^wss?:\/\//.test(t[1] || '') && t[2] !== 'read').map(t => t[1]) : [];
      Mado.store.set(key, { ts: Date.now(), data: mine });
    } catch { mine = []; }
  }
  return Mado.mergeRelays(ctx.cfg.relays, (Mado.store.get('mado-relays:' + author) || {}).data || [], mine || []);
}
// Firma (con Amber la página se va y vuelve: la operación queda guardada y se retoma).
async function sign(act, tmpl, extra = {}) {
  await V.ready();
  Mado.Signer.setOp({ name: 'blog', act, hash: location.hash, tmpl, extra });
  return Mado.Signer.sign(tmpl, url => { try { window.open(url, '_blank', 'noopener'); } catch {} toast(ctx.T.vBunkerAuth); });
}
async function publish(ev) {
  const relays = await relaysFor();
  const res = await Mado.publish(relays, ev, ctx.cfg.advanced.timeoutMs);
  return Object.values(res).filter(r => r.ok).length;
}
const now = () => Math.floor(Date.now() / 1000);
const coord = p => p.isArticle && p.d ? `${p.kind}:${p.pubkey}:${p.d}` : '';

// Plantillas de cada acción.
const tmplReact = p => ({ kind: 7, created_at: now(), content: '+',
  tags: [['e', p.id, '', p.pubkey], ...(coord(p) ? [['a', coord(p)]] : []), ['p', p.pubkey], ['k', String(p.kind)]] });
// Comentario: a una nota, respuesta NIP-10 (kind 1); a un artículo, comentario NIP-22 (kind 1111).
function tmplComment(p, text, parent) {
  if (!p.isArticle) {
    const tags = [['e', p.id, '', 'root', p.pubkey]];
    if (parent) tags.push(['e', parent.id, '', 'reply', parent.pubkey]);
    [...new Set([p.pubkey, parent && parent.pubkey].filter(Boolean))].forEach(k => tags.push(['p', k]));
    return { kind: 1, created_at: now(), content: text, tags };
  }
  const c = coord(p), tags = [['A', c, ''], ['K', String(p.kind)], ['P', p.pubkey]];
  if (parent) tags.push(['e', parent.id, '', parent.pubkey], ['k', String(parent.kind)], ['p', parent.pubkey]);
  else tags.push(['a', c, ''], ['e', p.id, '', p.pubkey], ['k', String(p.kind)], ['p', p.pubkey]);
  return { kind: 1111, created_at: now(), content: text, tags };
}

async function finishReact(p, ev) {
  const ok = await publish(ev);
  if (!ok) return toast(ctx.T.vPubFail, 'err');
  ctx.published('react', p, ev);
}
async function finishComment(p, ev) {
  const ok = await publish(ev);
  if (!ok) return toast(ctx.T.vPubFail, 'err');
  ctx.published('comment', p, ev);
  toast(ctx.T.vPublished, 'ok');
}

V.react = async p => {
  if (!(await V.login())) return;
  try { const ev = await sign('react', tmplReact(p)); Mado.Signer.doneOp(); await finishReact(p, ev); }
  catch (e) { if (e instanceof Mado.Signer.AmberAway) return; Mado.Signer.doneOp(); toast(errText(e), 'err'); }
};
V.comment = async (p, text, parent) => {
  text = String(text || '').trim();
  if (!text) { toast(ctx.T.vEmpty, 'err'); return false; }
  if (!(await V.login())) return false;
  try { const ev = await sign('comment', tmplComment(p, text, parent)); Mado.Signer.doneOp(); await finishComment(p, ev); return true; }
  catch (e) { if (e instanceof Mado.Signer.AmberAway) return false; Mado.Signer.doneOp(); toast(errText(e), 'err'); return false; }
};

/* ---------- Zaps (NIP-57) ---------- */
// Datos LNURL del autor (lud16 nombre@dominio o lud06).
async function lnurlInfo() {
  const prof = ctx.author() || {};
  let url = '';
  if (prof.lud16 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(prof.lud16)) { const [n, d] = prof.lud16.trim().split('@'); url = `https://${d}/.well-known/lnurlp/${encodeURIComponent(n)}`; }
  else if (prof.lud06) { await V.ready(); try { url = MadoNostr.lnurlDecode(prof.lud06.trim()); } catch {} }
  if (!/^https:\/\//.test(url)) return { error: 'noln' };
  try {
    const r = await fetch(url); const j = await r.json();
    if (!j.callback || j.status === 'ERROR') return { error: 'err' };
    return { ...j, lnurl: prof.lud06 || '' };
  } catch { return { error: 'err' }; }
}
const fmt = n => Mado.fmtCount(n, ctx.lang);

// Con sesión, la petición de zap la firma quien visita. Sin sesión, zap anónimo (NIP-57 `anon`,
// firmado con una clave de un solo uso). Si el monedero del autor no admite zaps de Nostr, se avisa
// y se paga como pago Lightning normal (LNURL-pay, sin recibo en Nostr).
V.zap = async p => {
  const T = ctx.T, info = await lnurlInfo();
  if (info.error) return toast(info.error === 'noln' ? T.vZapNoLn : T.vZapErr, 'err');
  const nostrOk = !!info.allowsNostr && /^[0-9a-f]{64}$/.test(info.nostrPubkey || '');
  const min = Math.ceil((info.minSendable || 1000) / 1000), max = Math.floor((info.maxSendable || 1e11) / 1000);
  const presets = [21, 100, 500, 1000, 5000].filter(v => v >= min && v <= max);
  const maxMsg = nostrOk ? 280 : Math.max(0, Math.min(280, +info.commentAllowed || 0));
  const who = () => !nostrOk ? `<p class="mado-sheet-text mado-zap-plain">${T.vZapPlain}</p>`
    : V.session() ? '' : `<p class="mado-sheet-hint mado-zap-who">${T.vZapAnon} <button type="button" class="mado-link" data-signin>${T.vZapSignIn}</button></p>`;
  const d = sheet(`<form method="dialog" class="mado-sheet-box mado-zap">
    <h2>⚡ ${T.vZapTitle}</h2>
    <div class="mado-zap-amounts">${presets.map((v, i) => `<button type="button" class="mado-btn${i === 1 || presets.length === 1 ? ' is-on' : ''}" data-amt="${v}">${fmt(v)}</button>`).join('')}</div>
    <label class="mado-sheet-label">${T.vZapAmount} <input type="number" name="amt" min="${min}" max="${max}" value="${presets[1] || presets[0] || min}" inputmode="numeric"></label>
    <span class="mado-sheet-hint">${T.vZapRange(fmt(min), fmt(max))}</span>
    ${maxMsg ? `<label class="mado-sheet-label">${T.vZapComment} <input type="text" name="msg" maxlength="${maxMsg}"></label>` : ''}
    <div class="mado-zap-whobox">${who()}</div>
    <button type="button" class="mado-btn mado-primary" data-zap>${T.vZapSend(fmt(presets[1] || presets[0] || min))}</button>
    <div class="mado-zap-pay" hidden></div>
    <p class="mado-sheet-msg" aria-live="polite"></p>
    <button value="cancel" class="mado-link">${T.vCancel}</button></form>`);
  const amt = d.querySelector('[name=amt]'), send = d.querySelector('[data-zap]');
  const sync = () => { send.textContent = T.vZapSend(fmt(+amt.value || 0)); d.querySelectorAll('[data-amt]').forEach(b => b.classList.toggle('is-on', +b.dataset.amt === +amt.value)); };
  d.querySelectorAll('[data-amt]').forEach(b => { b.onclick = () => { amt.value = b.dataset.amt; sync(); }; });
  amt.oninput = sync;
  const bindWho = () => { const b = d.querySelector('[data-signin]'); if (b) b.onclick = async () => { if (await V.login()) d.querySelector('.mado-zap-whobox').innerHTML = who(); }; };
  bindWho();
  send.onclick = async () => {
    const sats = Math.round(+amt.value);
    if (!(sats >= min && sats <= max)) return msg(d, T.vZapRange(fmt(min), fmt(max)), 'err');
    const text = ((d.querySelector('[name=msg]') || {}).value || '').trim();
    const pay = { callback: info.callback, lnurl: info.lnurl };
    if (!nostrOk) { msg(d, T.vWait); return payZap(p, null, pay, d, sats, text); }
    const anon = !V.session();
    const relays = (anon ? Mado.mergeRelays(ctx.cfg.relays, (Mado.store.get('mado-relays:' + p.pubkey) || {}).data || []) : await relaysFor()).slice(0, 6);
    const tags = [['relays', ...relays], ['amount', String(sats * 1000)], ['p', p.pubkey], ['e', p.id], ['k', String(p.kind)]];
    if (coord(p)) tags.push(['a', coord(p)]);
    if (info.lnurl) tags.push(['lnurl', info.lnurl]);
    if (anon) tags.push(['anon']);
    const tmpl = { kind: 9734, created_at: now(), content: text, tags };
    msg(d, T.vWait);
    try {
      if (anon) { await V.ready(); return payZap(p, MadoNostr.signAnon(tmpl), pay, d, sats); }
      const ev = await sign('zap', tmpl, { info: pay });
      Mado.Signer.doneOp();
      await payZap(p, ev, pay, d, sats);
    } catch (e) { if (e instanceof Mado.Signer.AmberAway) return; Mado.Signer.doneOp(); msg(d, errText(e), 'err'); }
  };
};
function msg(d, t, k = '') { const m = d.querySelector('.mado-sheet-msg'); if (m) { m.textContent = t; m.className = 'mado-sheet-msg ' + k; } }

// Pide la factura (con la petición de zap firmada, o sin ella si es un pago normal) y la paga
// con WebLN o enseña el QR. Zap: se confirma con el recibo (9735). Pago normal: con LUD-21 (`verify`)
// si el servicio lo ofrece; si no, no hay forma de saberlo y solo se avisa.
async function payZap(p, ev, info, d, sats, comment = '') {
  const T = ctx.T;
  if (!d) d = sheet(`<form method="dialog" class="mado-sheet-box mado-zap"><h2>⚡ ${T.vZapTitle}</h2><div class="mado-zap-pay" hidden></div><p class="mado-sheet-msg" aria-live="polite"></p><button value="cancel" class="mado-link">${T.vCancel}</button></form>`);
  sats = sats || Math.round(+((ev && ev.tags.find(t => t[0] === 'amount')) || [])[1] / 1000 || 0);
  let pr = '', verify = '';
  try {
    const u = new URL(info.callback);
    u.searchParams.set('amount', String(sats * 1000));
    if (ev) { u.searchParams.set('nostr', JSON.stringify(ev)); if (info.lnurl) u.searchParams.set('lnurl', info.lnurl); }
    else if (comment) u.searchParams.set('comment', comment);
    const j = await (await fetch(u.href)).json();
    pr = j.pr || '';
    verify = /^https:\/\//.test(j.verify || '') ? j.verify : '';
    if (!pr) return msg(d, T.vZapErr + (j.reason ? ' · ' + j.reason : ''), 'err');
  } catch { return msg(d, T.vZapErr, 'err'); }
  d.querySelectorAll('.mado-zap-amounts, label, [data-zap], .mado-sheet-hint, .mado-zap-whobox').forEach(el => { el.hidden = true; });
  const since = now() - 120;
  const paid = () => { msg(d, ev ? T.vZapPaid : T.vZapSent, 'ok'); if (ev) ctx.published('zap', p, { sats }); };
  // 1) WebLN (Alby y similares): paga sin salir de la página.
  if (window.webln) {
    try { await window.webln.enable(); await window.webln.sendPayment(pr); msg(d, T.vZapSent, 'ok'); if (ev) ctx.published('zap', p, { sats }); setTimeout(() => d.open && d.close(), 2500); return; }
    catch {}
  }
  // 2) QR + copiar + abrir el monedero; se espera la confirmación.
  await V.ready();
  const box = d.querySelector('.mado-zap-pay');
  box.hidden = false;
  box.innerHTML = `<p class="mado-sheet-text">${T.vZapPay}</p>
    <a class="mado-zap-qr" href="lightning:${pr}">${MadoNostr.qrSvg('lightning:' + pr.toUpperCase(), 4)}</a>
    <div class="mado-zap-btns"><a class="mado-btn mado-primary" href="lightning:${pr}">${T.vZapOpen}</a><button type="button" class="mado-btn" data-copy>${T.vZapCopy}</button></div>`;
  box.querySelector('[data-copy]').onclick = async e => { try { await navigator.clipboard.writeText(pr); e.target.textContent = T.vZapCopied; } catch {} };
  if (!ev && !verify) return msg(d, T.vZapPlainWait);
  msg(d, T.vZapWaiting);
  const stop = Date.now() + 5 * 60000;
  const poll = async () => {
    if (!d.open || Date.now() > stop) return;
    try {
      if (ev) {
        const got = await Mado.query(ctx.cfg.relays, { kinds: [9735], '#p': [p.pubkey], since, limit: 50 }, { timeout: 4000 });
        if (got.some(r => (r.tags.find(t => t[0] === 'bolt11') || [])[1] === pr)) return paid();
      } else {
        const j = await (await fetch(verify)).json();
        if (j && j.settled) return paid();
      }
    } catch {}
    setTimeout(poll, 4000);
  };
  setTimeout(poll, 4000);
}

/* ---------- Volver de Amber ---------- */
// La firma ya está guardada: se repite la misma operación y esta vez sigue hasta el final.
V.resume = async (op, p) => {
  await V.ready();
  const S = Mado.Signer;
  try {
    if (op.name === 'blog-login') { await S.loginAmber(); S.doneOp(); ctx.viewerChanged(); return; }
    if (!p) return S.doneOp();
    const ev = await S.sign(op.tmpl);
    S.doneOp();
    if (op.act === 'react') await finishReact(p, ev);
    else if (op.act === 'comment') await finishComment(p, ev);
    else if (op.act === 'zap') await payZap(p, ev, op.extra.info);
  } catch (e) { if (e instanceof S.AmberAway) return; S.doneOp(); toast(errText(e), 'err'); }
};
})();
