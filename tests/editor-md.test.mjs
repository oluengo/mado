// Editor visual: abrir y guardar sin tocar nada deja el mismo Markdown (MAD-013).
// Uso: cd tests && npm install && npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const here = p => new URL(p, import.meta.url);
const dom = new JSDOM('<div id="x"></div>', { runScripts: 'outside-only' });
const w = dom.window;
for (const f of ['node_modules/marked/marked.min.js', 'node_modules/dompurify/dist/purify.min.js', '../assets/js/editor-md.js'])
  w.eval(readFileSync(here(f), 'utf8'));
const roundtrip = md => { const d = w.document.getElementById('x'); d.innerHTML = w.MadoMd.toHtml(md); return w.MadoMd.toMd(d); };

const SAME = {
  'enlace nostr:': 'Mira [la nota](nostr:npub1xrj29939gzkqf3ndp2jt7fyc5gyzjrq8abcdef) y [otra](nostr:note1abc).\n',
  'nostr: suelto': 'Hola nostr:npub1abcdef y fin.\n',
  'imagen con título': '![alt de la foto](https://example.com/1.jpg "Título de la foto")\n',
  'enlace con título': '[web](https://example.com "Título del \\"enlace\\"")\n',
  'código': 'Texto `nostr:npub1x` y\n\n```js\nconst a = \'[x](nostr:y)\';\n```\n',
  'mailto': '[correo](mailto:yo@example.com)\n',
  'tabla': '| a | b |\n| --- | --- |\n| 1 | 2 |\n'
};
for (const [name, md] of Object.entries(SAME)) {
  test('se conserva: ' + name, () => {
    assert.equal(roundtrip(md), md);
    assert.equal(w.MadoMd.unsupported(md), false);
  });
}

const WARN = {
  'casillas': '- [ ] tarea\n- [x] hecha\n',
  'HTML': 'Hola <b>x</b>\n',
  'notas al pie': 'Texto[^1]\n\n[^1]: nota\n'
};
for (const [name, md] of Object.entries(WARN)) {
  test('avisa: ' + name, () => assert.equal(w.MadoMd.unsupported(md), true));
}
