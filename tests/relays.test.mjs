// Lectura de relés y zaps (MAD-015). Uso: cd tests && npm install && npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startRelay, keys, sign } from './lib/relay.mjs';
import { loadCore } from './lib/core.mjs';

const A = keys('autor'), Z = keys('servidor-lightning'), F = keys('falso');

test('fetchMany pagina cada relé por su cuenta', async () => {
  const r1 = await startRelay(Array.from({ length: 250 }, (_, i) => sign(A, { kind: 1, created_at: 1000 + i, content: 'uno ' + i })));
  const r2 = await startRelay(Array.from({ length: 250 }, (_, i) => sign(A, { kind: 1, created_at: 5000 + i, content: 'dos ' + i })));
  try {
    const { Mado } = loadCore('http://blog.test/');
    const evs = await Mado.fetchMany([r1.url, r2.url], { authors: [A.pk], kinds: [1] }, 600, 3000);
    assert.equal(evs.length, 500);
  } finally { await r1.close(); await r2.close(); }
});

test('zaps: solo cuentan los recibos del servidor Lightning del autor', async () => {
  const post = sign(A, { kind: 1, content: 'hola' });
  const receipt = (k, msats) => sign(k, { kind: 9735, tags: [['e', post.id], ['p', A.pk], ['description', JSON.stringify({ tags: [['amount', String(msats)]] })]] });
  const r = await startRelay([post, receipt(Z, 21000), receipt(F, 5000000)]);
  try {
    const { Mado } = loadCore('http://blog.test/');
    const ok = await Mado.fetchInteractions([r.url], [{ id: post.id }], { zaps: true, zapSigner: Z.pk }, 3000);
    assert.equal(ok[post.id].zaps, 1); assert.equal(ok[post.id].sats, 21);
    const none = await Mado.fetchInteractions([r.url], [{ id: post.id }], { zaps: true }, 3000);
    assert.equal(none[post.id].zaps, 0);
  } finally { await r.close(); }
});

test('relés ws:// en una web https: fuera, salvo localhost', () => {
  const { Mado } = loadCore('https://blog.test/');
  assert.equal(Mado.relayUsable('ws://100.87.77.82:4896'), false);
  assert.equal(Mado.relayUsable('ws://127.0.0.1:7777'), true);
  assert.equal(Mado.relayUsable('wss://nos.lol'), true);
});
