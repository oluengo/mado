/* Mado — sesión de la página de configuración.
   (También la usan los visitantes del blog para reaccionar, comentar y hacer zaps.)
   Se entra con un firmante: extensión del navegador (NIP-07), Amber en Android (NIP-55, por enlace)
   o bunker (NIP-46: nsec.app, Amber como bunker…). Mado nunca ve ni guarda una nsec; con bunker
   solo guarda la clave temporal de esa conexión. Cada firma se comprueba (autor y firma válidos).
   Necesita core.js y vendor/nostr-signer.js. */
(function () {
'use strict';
const KEY = 'mado-session', OP = 'mado-op', AMB_RES = 'mado-amber.res', AMB_REQ = 'mado-amber.req';
const N = () => window.MadoNostr;

class AmberAway extends Error { constructor() { super('amber'); } }
class SignErr extends Error { constructor(code) { super(code); this.code = code; } }

const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))]
  .map(b => b.toString(16).padStart(2, '0')).join('');

/* ---------- Amber (NIP-55 por enlace) ----------
   Cada petición abre Amber con callbackUrl; Amber vuelve a esta página con el resultado en la URL.
   El resultado se guarda y la operación pendiente se repite desde el principio. */
const Amber = {
  async call(type, content, extra = {}) {
    const k = await sha(type + '|' + (extra.current || '') + '|' + content);
    const res = Mado.store.get(AMB_RES) || {};
    if (res[k] != null) return res[k];
    const id = Math.random().toString(36).slice(2, 10);
    Mado.store.set(AMB_REQ, { id, k });
    const u = new URL(location.href);
    u.hash = ''; u.searchParams.delete('amber'); u.searchParams.delete('result'); u.searchParams.set('amber', id);
    const cb = u.href + '&result=';
    const q = new URLSearchParams({ compressionType: 'none', returnType: type === 'sign_event' ? 'event' : 'signature', type, appName: 'Mado' });
    if (extra.current) q.set('current_user', extra.current);
    if (type === 'get_public_key') q.set('permissions', JSON.stringify((Mado.Signer.amberKinds || [30078]).map(kind => ({ type: 'sign_event', kind }))));
    location.href = `nostrsigner:${encodeURIComponent(content)}?${q}&callbackUrl=${encodeURIComponent(cb)}`;
    throw new AmberAway();
  },
  // Al volver de Amber: guarda el resultado y limpia la URL. true si había resultado.
  collect() {
    const u = new URL(location.href), id = u.searchParams.get('amber');
    if (!id) return false;
    const i = location.href.indexOf('&result=');
    let r = i >= 0 ? location.href.slice(i + 8) : '';
    try { r = decodeURIComponent(r); } catch {}
    const req = Mado.store.get(AMB_REQ);
    if (req && req.id === id && r) { const res = Mado.store.get(AMB_RES) || {}; res[req.k] = r; Mado.store.set(AMB_RES, res); }
    Mado.store.del(AMB_REQ);
    u.searchParams.delete('amber'); u.searchParams.delete('result');
    try { history.replaceState(null, '', u.pathname + u.search + location.hash.replace(/&result=.*$/, '')); } catch {}
    return !!r;
  },
  clear() { Mado.store.del(AMB_RES); Mado.store.del(AMB_REQ); }
};

// Con bunker (NIP-46) la firma viaja por relés: si el firmante no contesta (p. ej. sus relés no
// conectan), se deja de esperar a los 45 s y se avisa. Si pide aprobar en su web (onauth), 3 min.
const BUNKER_WAIT = 45000, BUNKER_AUTH_WAIT = 180000;
function bunkerWait(run, onauth, pk) {
  return new Promise((resolve, reject) => {
    let t;
    const arm = ms => { clearTimeout(t); t = setTimeout(() => { if (pk) try { N().bunkerClose(pk); } catch {} reject(new SignErr('bunker-timeout')); }, ms); };
    arm(BUNKER_WAIT);
    run(url => { arm(BUNKER_AUTH_WAIT); if (onauth) onauth(url); })
      .then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

const toHex = v => { try { return Mado.npubToHex(String(v || '').trim()); } catch { return ''; } };

Mado.Signer = {
  AmberAway, SignErr,
  isAndroid: /Android/i.test(navigator.userAgent),
  session: () => Mado.store.get(KEY),
  logout() {
    const s = Mado.store.get(KEY);
    if (s && s.method === 'bunker') try { N().bunkerClose(s.pubkey); } catch {}
    Mado.store.del(KEY); Mado.store.del(OP); Amber.clear();
  },
  async loginNip07() {
    if (!window.nostr) throw new SignErr('nip07');
    const pk = toHex(await window.nostr.getPublicKey());
    if (!pk) throw new SignErr('signer');
    Mado.store.set(KEY, { pubkey: pk, method: 'nip07' });
    return pk;
  },
  async loginBunker(input, onauth) {
    if (!N()) throw new SignErr('bunker');
    const r = await bunkerWait(au => N().bunkerConnect(input, au), onauth);
    Mado.store.set(KEY, { pubkey: r.pubkey, method: 'bunker', sk: r.sk, bp: r.bp });
    return r.pubkey;
  },
  async loginAmber() {
    const pk = toHex(await Amber.call('get_public_key', ''));
    if (!pk) throw new SignErr('signer');
    Mado.store.set(KEY, { pubkey: pk, method: 'amber' });
    return pk;
  },
  // Firma una plantilla {kind, created_at, tags, content} con la sesión activa.
  async sign(t, onauth) {
    const s = Mado.store.get(KEY);
    if (!s) throw new SignErr('nosession');
    const base = { kind: t.kind, created_at: t.created_at, tags: t.tags, content: t.content, pubkey: s.pubkey };
    let ev = null;
    if (s.method === 'nip07') {
      if (!window.nostr) throw new SignErr('nip07');
      if (toHex(await window.nostr.getPublicKey()) !== s.pubkey) throw new SignErr('nip07-other');
      ev = await window.nostr.signEvent(base);
    } else if (s.method === 'bunker') {
      ev = await bunkerWait(au => N().bunkerSign(s, base, au), onauth, s.pubkey);
    } else if (s.method === 'amber') {
      base.id = N().eventHash(base);
      const r = await Amber.call('sign_event', JSON.stringify(base), { current: Mado.hexToNpub(s.pubkey) });
      try { ev = JSON.parse(r); } catch {}
      if (!ev && /^[0-9a-f]{128}$/i.test(r)) ev = { ...base, sig: r };
    }
    if (!ev || ev.pubkey !== s.pubkey || !(N() ? N().verify(ev) : true)) throw new SignErr('signer');
    return ev;
  },
  // Cifrado NIP-44 (mensajes privados NIP-17 del visor). Con Amber por enlace no se puede:
  // cada mensaje sería un viaje a Amber; con Amber como bunker sí.
  canEncrypt() { const s = Mado.store.get(KEY); return !!s && (s.method === 'bunker' || (s.method === 'nip07' && !!(window.nostr && window.nostr.nip44))); },
  async encrypt(peer, text) {
    const s = Mado.store.get(KEY);
    if (!s) throw new SignErr('nosession');
    if (s.method === 'nip07') { if (!(window.nostr && window.nostr.nip44)) throw new SignErr('nip44'); return window.nostr.nip44.encrypt(peer, text); }
    if (s.method === 'bunker') return bunkerWait(() => N().bunkerEncrypt(s, peer, text), null, s.pubkey);
    throw new SignErr('nip44');
  },
  async decrypt(peer, data) {
    const s = Mado.store.get(KEY);
    if (!s) throw new SignErr('nosession');
    if (s.method === 'nip07') { if (!(window.nostr && window.nostr.nip44)) throw new SignErr('nip44'); return window.nostr.nip44.decrypt(peer, data); }
    if (s.method === 'bunker') return bunkerWait(() => N().bunkerDecrypt(s, peer, data), null, s.pubkey);
    throw new SignErr('nip44');
  },
  // Operación pendiente: con Amber la página se recarga al volver y se retoma desde aquí.
  setOp: op => Mado.store.set(OP, op),
  getOp: () => Mado.store.get(OP),
  doneOp() { Mado.store.del(OP); Amber.clear(); },
  collect: () => Amber.collect()
};
})();
