// En el navegador, con relés simulados (MAD-019): blog, enlaces, búsqueda, CSP y editor.
// Uso: cd tests && npm install && npx playwright install chromium && npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startRelay, keys, sign } from './lib/relay.mjs';
import { loadCore } from './lib/core.mjs';
import { serve } from './lib/serve.mjs';

const A = keys('autor-e2e'), V = keys('visita-e2e');
const ID = loadCore().Mado.hexToNpub(V.pk);
const NOSTR_MD = `Mira [la nota](nostr:${ID}) y nostr:${ID}.\n\n\`\`\`\nnostr:${ID} [x](nostr:${ID})\n\`\`\`\n\n![foto](https://example.com/a.jpg "Título")\n`;
const now = Math.floor(Date.now() / 1000);
const events = [
  sign(A, { kind: 0, content: JSON.stringify({ name: 'Autora', about: 'Escribe sobre "https://example.com/sobre" y <https://example.com/b>' }) }),
  sign(A, { kind: 30023, created_at: now, tags: [['d', 'con-nostr'], ['title', 'Con enlaces nostr'], ['t', 'prueba']], content: NOSTR_MD }),
  ...Array.from({ length: 24 }, (_, i) => sign(A, { kind: 30023, created_at: now - 1000 - i * 60, tags: [['d', 'art-' + i], ['title', 'Artículo número ' + i], ['t', 'serie']], content: 'Texto del artículo ' + i })),
];
let relay, site, browser;
const errs = [], csp = [];
before(async () => {
  relay = await startRelay(events);
  const cfg = JSON.stringify({ author: { npub: loadCore().Mado.hexToNpub(A.pk) }, relays: [relay.url], site: { pageSize: 10 }, advanced: { cacheDays: 0, timeoutMs: 3000 } });
  site = await serve({ '/config.json': cfg });
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
});
after(async () => { await browser.close(); await site.close(); await relay.close(); });
async function page() {
  const ctx = await browser.newContext({ locale: 'es-ES' });
  await ctx.exposeFunction('testSign', ev => sign(A, ev));
  await ctx.addInitScript(pk => { window.nostr = { getPublicKey: async () => pk, signEvent: async e => window.testSign(e) }; }, A.pk);
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  return p;
}
const view = p => p.locator('#mado-view');

test('portada y artículo: enlaces nostr: y código; sin errores ni CSP', async () => {
  const p = await page();
  await p.goto(site.url + '#/'); await p.waitForSelector('#mado-view a[href^="#/post/"]');
  await p.goto(site.url + '#/post/con-nostr'); await p.waitForSelector('.mado-body');
  const links = await p.$$eval('.mado-body a', as => as.map(a => [a.getAttribute('href'), a.textContent]));
  assert.deepEqual(links.map(l => l[0]), ['https://njump.me/' + ID, 'https://njump.me/' + ID]);
  assert.equal(links[0][1], 'la nota');
  assert.equal(await p.$eval('.mado-body pre', e => e.textContent.trim()), `nostr:${ID} [x](nostr:${ID})`);
  assert.equal(await p.$eval('.mado-body img', e => e.getAttribute('title')), 'Título');
  // La CSP está puesta: un script en línea no se ejecuta.
  assert.equal(await p.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.__inl = 1'; document.head.append(s); return window.__inl || 0; }), 0);
  csp.length = 0;
  assert.deepEqual(errs, []);
});

test('búsqueda: la página 2 busca lo mismo', async () => {
  const p = await page();
  await p.goto(site.url + '#/search/Artículo/page/2'); await p.waitForTimeout(1500);
  assert.ok(await view(p).locator('a[href^="#/post/"]').count() > 0, 'hay resultados en la página 2');
});

test('una dirección con un % suelto no deja el blog en blanco', async () => {
  const p = await page();
  await p.goto(site.url + '#/search/100%'); await p.waitForTimeout(1500);
  assert.ok((await view(p).innerText()).trim().length > 0);
  assert.deepEqual(errs, []);
});

test('«sobre mí»: direcciones entre comillas y < >', async () => {
  const p = await page();
  await p.goto(site.url + '#/about'); await p.waitForTimeout(1500);
  const hrefs = await p.$$eval('#mado-view .mado-text a', as => as.map(a => a.getAttribute('href')));
  assert.ok(hrefs.includes('https://example.com/sobre') && hrefs.includes('https://example.com/b'), hrefs.join(' '));
});

test('editor: abrir y publicar sin tocar nada deja el mismo Markdown', async () => {
  const p = await page();
  await p.goto(site.url + 'admin.html'); await p.click('#l-nip07');
  await p.waitForSelector('#go-articles:not([hidden])'); await p.click('#go-articles');
  await p.click('[data-edit="con-nostr"]'); await p.waitForSelector('#ed-body');
  const n = relay.received.length;
  await p.click('#au-publish');
  await p.waitForFunction(() => /\d/.test((document.querySelector('#msg') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  const pub = relay.received.slice(n).find(e => e.kind === 30023);
  assert.ok(pub, 'publicado');
  assert.equal(pub.content.trim(), NOSTR_MD.trim());
  assert.deepEqual(csp, []); assert.deepEqual(errs, []);
});
