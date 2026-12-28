// Relé de pruebas (NIP-01 mínimo): REQ con ids/authors/kinds/#x/since/until/limit, EVENT y CLOSE.
import { WebSocketServer } from 'ws';
import { schnorr } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';

export const keys = seed => { const sk = sha256(new TextEncoder().encode('mado-test-' + seed)); return { sk, pk: bytesToHex(schnorr.getPublicKey(sk)) }; };
export function sign(k, ev) {
  const e = { pubkey: k.pk, created_at: ev.created_at ?? Math.floor(Date.now() / 1000), kind: ev.kind, tags: ev.tags || [], content: ev.content || '' };
  e.id = bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content]))));
  e.sig = bytesToHex(schnorr.sign(e.id, k.sk));
  return e;
}
const match = (f, e) => (!f.ids || f.ids.includes(e.id)) && (!f.authors || f.authors.includes(e.pubkey)) && (!f.kinds || f.kinds.includes(e.kind))
  && (f.since == null || e.created_at >= f.since) && (f.until == null || e.created_at <= f.until)
  && Object.keys(f).filter(k => k[0] === '#').every(k => e.tags.some(t => t[0] === k.slice(1) && f[k].includes(t[1])));

export function startRelay(events = []) {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' }), store = [...events], received = [], reqs = [];
  wss.on('connection', ws => ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m[0] === 'REQ') {
      const [, sub, ...filters] = m, out = new Map(); reqs.push(filters);
      for (const f of filters) store.filter(e => match(f, e)).sort((a, b) => b.created_at - a.created_at).slice(0, f.limit ?? 500).forEach(e => out.set(e.id, e));
      for (const e of out.values()) ws.send(JSON.stringify(['EVENT', sub, e]));
      ws.send(JSON.stringify(['EOSE', sub]));
    } else if (m[0] === 'EVENT') { received.push(m[1]); store.push(m[1]); ws.send(JSON.stringify(['OK', m[1].id, true, ''])); }
  }));
  return new Promise(res => wss.on('listening', () => res({ url: `ws://127.0.0.1:${wss.address().port}`, store, received, reqs, close: () => new Promise(r => { wss.clients.forEach(c => c.terminate()); wss.close(r); }) })));
}
