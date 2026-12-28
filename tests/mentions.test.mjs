// Menciones de perfiles en el texto (MAD-018): «@Nombre» con enlace a njump.me.
// Uso: cd tests && npm install && npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { startRelay, keys, sign } from './lib/relay.mjs';

const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only', url: 'https://oluengo.github.io/blog/' });
const w = dom.window;
w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
for (const f of ['../assets/js/vendor/marked.min.js', '../assets/js/vendor/purify.min.js', '../assets/js/vendor/nostr-verify.js', '../assets/js/core.js'])
  w.eval(readFileSync(new URL(f, import.meta.url), 'utf8'));
const M = w.Mado;
const ANA = keys('ana'), SIN = keys('sin-nombre'), MAL = keys('con-img');
const hexBytes = h => h.match(/../g).map(b => parseInt(b, 16));
const npub = k => M.hexToNpub(k.pk), nprof = k => M.bech32Encode('nprofile', [0, 32, ...hexBytes(k.pk)]);
const NOTE = M.bech32Encode('note', hexBytes('ab'.repeat(32)));
const short = k => '@' + npub(k).slice(0, 12) + '…';
const frag = html => { const t = w.document.createElement('template'); t.innerHTML = html; return t.content; };
const mentions = f => [...f.querySelectorAll('a.mado-mention')].map(a => [a.getAttribute('href').slice(17), a.textContent]);

// Todas las formas: nostr:npub, nostr:nprofile, suelto, con @, nprofile suelto y con @.
const ALL = `Hola nostr:${npub(ANA)}, nostr:${nprof(ANA)}, ${npub(SIN)} y @${npub(MAL)}; también ${nprof(SIN)} y @${nprof(MAL)}.`;
// Lo que no se toca: código, direcciones, enlaces con texto propio, note.
const KEEP = `[Ana](nostr:${npub(ANA)}) https://njump.me/${npub(ANA)} correo@${npub(ANA)} nostr:${NOTE}`;

let relay;
before(async () => {
  relay = await startRelay([
    sign(ANA, { kind: 0, content: JSON.stringify({ display_name: 'Ana', name: 'ana' }) }),
    sign(SIN, { kind: 0, content: JSON.stringify({ about: 'sin nombre' }) }),
    sign(MAL, { kind: 0, content: JSON.stringify({ name: '<img src=x onerror="window.__xss=1">Mal' }) })
  ]);
});
after(() => relay.close());

test('artículo: todas las formas salen como mención con enlace a njump.me', () => {
  M.profiles = {};
  const f = frag(M.md(ALL));
  assert.deepEqual(mentions(f), [[npub(ANA), short(ANA)], [nprof(ANA), short(ANA)], [npub(SIN), short(SIN)], [npub(MAL), short(MAL)], [nprof(SIN), short(SIN)], [nprof(MAL), short(MAL)]]);
  assert.equal(f.textContent.includes('@@'), false);
});
test('artículo: código, direcciones, enlaces con texto y note no cambian', () => {
  const f = frag(M.md('`' + npub(ANA) + '` y\n\n```\nnostr:' + npub(ANA) + '\n```\n\n' + KEEP));
  assert.equal(f.querySelectorAll('a.mado-mention').length, 0);
  assert.equal(f.querySelector('p code').textContent, npub(ANA));
  const hrefs = [...f.querySelectorAll('a')].map(a => [a.getAttribute('href'), a.textContent]);
  assert.deepEqual(hrefs[0], ['https://njump.me/' + npub(ANA), 'Ana']);
  assert.equal(hrefs[1][0], 'https://njump.me/' + npub(ANA));
  assert.deepEqual(hrefs.at(-1), ['https://njump.me/' + NOTE, NOTE.slice(0, 14) + '…']);
  assert.ok(f.textContent.includes('correo@' + npub(ANA)));
});
test('nota (linkify): las mismas formas; lo demás igual', () => {
  M.profiles = {};
  assert.deepEqual(mentions(frag(M.linkify(ALL))).map(m => m[1]), [short(ANA), short(ANA), short(SIN), short(MAL), short(SIN), short(MAL)]);
  const f = frag(M.linkify(KEEP.replace(/^\[Ana\]\([^)]*\) /, '') + ' `' + npub(ANA) + '`'));
  assert.equal(f.querySelectorAll('a.mado-mention').length, 0);
  assert.ok(f.textContent.includes('correo@' + npub(ANA)));
});
test('con el nombre en caché: «@Nombre»; el nombre con <img> se escapa', () => {
  M.profiles = { [ANA.pk]: { display_name: 'Ana', name: 'ana' }, [MAL.pk]: { name: '<img src=x onerror="window.__xss=1">Mal' }, [SIN.pk]: { about: 'x' } };
  for (const html of [M.md(ALL), M.linkify(ALL)]) {
    const f = frag(html);
    assert.equal(f.querySelectorAll('img').length, 0);
    assert.deepEqual(mentions(f).map(m => m[1]), ['@Ana', '@Ana', short(SIN), '@<img src=x onerror="window.__xss=1">Mal', short(SIN), '@<img src=x onerror="window.__xss=1">Mal']);
  }
});
test('resúmenes (stripMd): llevan el nombre y no un hueco', () => {
  M.profiles = { [ANA.pk]: { display_name: 'Ana' } };
  assert.equal(M.stripMd(`Gracias a nostr:${npub(ANA)} y @${npub(SIN)} por nostr:${NOTE}.`), `Gracias a @Ana y ${short(SIN)} por.`);
});
test('una sola consulta para los nombres que faltan; solo cambia el texto del enlace', async () => {
  M.profiles = {}; relay.reqs.length = 0;
  w.document.body.innerHTML = `<div id="a">${M.md(ALL)}</div><div id="b">${M.linkify(ALL)}</div>`;
  const first = w.document.querySelector('a.mado-mention');
  let saved = 0;
  await M.fillMentions(w.document, { relays: [relay.url], timeout: 3000, save: () => saved++ });
  assert.equal(relay.reqs.length, 1);
  assert.deepEqual(relay.reqs[0][0].authors.sort(), [ANA.pk, SIN.pk, MAL.pk].sort());
  assert.equal(saved, 1);
  assert.equal(w.document.querySelector('a.mado-mention'), first, 'el mismo elemento');
  assert.equal(first.textContent, '@Ana');
  assert.equal(w.document.querySelectorAll('img').length, 0);
  assert.equal(w.__xss, undefined);
  const texts = [...w.document.querySelectorAll('#b a.mado-mention')].map(a => a.textContent);
  assert.deepEqual(texts, ['@Ana', '@Ana', short(SIN), '@<img src=x onerror="window.__xss=1">Mal', short(SIN), '@<img src=x onerror="window.__xss=1">Mal']);
  await M.fillMentions(w.document, { relays: [relay.url], timeout: 3000 });
  assert.equal(relay.reqs.length, 1, 'con todo en caché no se vuelve a preguntar');
});
