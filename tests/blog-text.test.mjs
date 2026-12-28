// Blog: enlaces nostr:, direcciones y búsqueda (MAD-014). Uso: cd tests && npm install && npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only', url: 'https://oluengo.github.io/blog/' });
const w = dom.window;
for (const f of ['../assets/js/vendor/marked.min.js', '../assets/js/vendor/purify.min.js', '../assets/js/core.js'])
  w.eval(readFileSync(new URL(f, import.meta.url), 'utf8'));
const M = w.Mado, ID = 'npub1qqqsyqcyq5rqwzqfpg9scrgwpugpzysnzs23v9ccrydpk8qarc0jqm4mkk';
const frag = html => { const t = w.document.createElement('template'); t.innerHTML = html; return t.content; };

test('[texto](nostr:…) es un enlace a njump.me con su texto', () => {
  const a = frag(M.md(`Mira [la nota](nostr:${ID}) fin.`)).querySelector('a');
  assert.equal(a.getAttribute('href'), 'https://njump.me/' + ID);
  assert.equal(a.textContent, 'la nota');
});
test('nostr: suelto es un enlace corto', () => {
  const a = frag(M.md(`Hola nostr:${ID} adiós`)).querySelector('a');
  assert.equal(a.getAttribute('href'), 'https://njump.me/' + ID);
  assert.match(a.textContent, /^npub1qqqsyqcyq…$/);
});
test('los bloques y el código en línea no se tocan', () => {
  const f = frag(M.md('```\n[x](nostr:' + ID + ') y nostr:' + ID + '\n```\n\nY `nostr:' + ID + '`'));
  assert.equal(f.querySelectorAll('a').length, 0);
  assert.equal(f.querySelector('pre').textContent, `[x](nostr:${ID}) y nostr:${ID}\n`);
  assert.equal(f.querySelector('p code').textContent, 'nostr:' + ID);
});
test('linkify: direcciones entre comillas y entre < >', () => {
  const as = [...frag(M.linkify('Lee "https://ej.com/a" y <https://ej.com/b> y (https://ej.com/c).')).querySelectorAll('a')];
  assert.deepEqual(as.map(a => a.getAttribute('href')), ['https://ej.com/a', 'https://ej.com/b', 'https://ej.com/c']);
});
test('linkify: escapa el texto y conserva & en la dirección', () => {
  const f = frag(M.linkify("<b>x</b> it's https://ej.com/a?x=1&y=2 ok"));
  assert.equal(f.querySelector('b'), null);
  assert.equal(f.querySelector('a').getAttribute('href'), 'https://ej.com/a?x=1&y=2');
  assert.match(f.textContent, /^<b>x<\/b> it's /);
});
test('linkify: hashtags y nostr:', () => {
  const as = [...frag(M.linkify(`Hola #mado y nostr:${ID}`, t => '#/tag/' + t)).querySelectorAll('a')];
  assert.deepEqual(as.map(a => a.getAttribute('href')), ['#/tag/mado', 'https://njump.me/' + ID]);
});
test('resúmenes (stripMd): sin restos al quitar direcciones; los #hashtags se quedan (MAD-017)', () => {
  assert.equal(M.stripMd('Lee "https://a.com/x" y <https://b.com> y (https://c.com).'), 'Lee y y.');
  assert.equal(M.stripMd('## Título\n\nPan #cocina y «https://a.com» ### fin'), 'Título Pan #cocina y fin');
});
