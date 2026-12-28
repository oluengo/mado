// tools/static.mjs: páginas para compartir (MAD-015). Uso: cd tests && npm install && npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { startRelay, keys, sign } from './lib/relay.mjs';
import { loadCore } from './lib/core.mjs';

const A = keys('autor-static');
const art = d => sign(A, { kind: 30023, tags: [['d', d], ['title', 'Título ' + d]], content: 'Texto de ' + d });
// En otro proceso y sin bloquear: el relé de pruebas corre en este.
const run = async dir => (await promisify(execFile)('node', [new URL('../tools/static.mjs', import.meta.url).pathname, '--dir', dir, '--url', 'https://blog.test/'])).stdout;

test('una página no se borra si el artículo solo no ha llegado; sí tras tres pasadas o con kind 5', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mado-static-'));
  const npub = loadCore().Mado.hexToNpub(A.pk);
  const a = art('uno'), b = art('dos'), c = art('tres');
  let relay = await startRelay([a, b, c]);
  const cfg = () => writeFileSync(join(dir, 'config.json'), JSON.stringify({ author: { npub }, relays: [relay.url], advanced: { timeoutMs: 2000, verifySignatures: true } }));
  const again = async evs => { await relay.close(); relay = await startRelay(evs); cfg(); return run(dir); };
  try {
    cfg(); await run(dir);
    for (const s of ['uno', 'dos', 'tres']) assert.ok(existsSync(join(dir, 'p', s, 'index.html')), s);
    // «dos» no llega (relé que no contesta) y «tres» se borra con kind 5.
    const del = sign(A, { kind: 5, tags: [['a', `30023:${A.pk}:tres`], ['k', '30023']] });
    await again([a, c, del]);
    assert.ok(existsSync(join(dir, 'p', 'dos', 'index.html')), 'dos se conserva (1/3)');
    assert.ok(!existsSync(join(dir, 'p', 'tres')), 'tres borrado');
    assert.equal(JSON.parse(readFileSync(join(dir, 'p', 'index.json'), 'utf8')).posts.dos, 'dos');
    await again([a, del]);
    assert.ok(existsSync(join(dir, 'p', 'dos', 'index.html')), 'dos se conserva (2/3)');
    await again([a, del]);
    assert.ok(!existsSync(join(dir, 'p', 'dos')), 'dos borrado a la tercera');
  } finally { await relay.close(); }
});
