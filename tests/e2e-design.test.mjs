// En el navegador, con relés simulados: menciones (MAD-018) y diseño (MAD-017).
// Uso: cd tests && npm install && npx playwright install chromium && npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startRelay, keys, sign } from './lib/relay.mjs';
import { loadCore } from './lib/core.mjs';
import { serve } from './lib/serve.mjs';

const { Mado } = loadCore();
const A = keys('autor-design'), ANA = keys('ana-design'), BAD = keys('bad-design');
const now = Math.floor(Date.now() / 1000), npub = k => Mado.hexToNpub(k.pk);
const events = [
  sign(A, { kind: 0, content: JSON.stringify({ name: 'Autora' }) }),
  sign(ANA, { kind: 0, content: JSON.stringify({ display_name: 'Ana Ruiz' }) }),
  sign(BAD, { kind: 0, content: JSON.stringify({ name: '<img src=x onerror="window.__xss=1">Bad' }) }),
  sign(A, { kind: 30023, created_at: now - 10, tags: [['d', 'menciones'], ['title', 'Menciones'], ['t', 'nostr']], content: `Gracias a nostr:${npub(ANA)} y a @${npub(BAD)}.` }),
  ...Array.from({ length: 4 }, (_, i) => sign(A, { kind: 30023, created_at: now - 100 - i, tags: [['d', 'a' + i], ['title', 'Artículo ' + i], ['t', 'serie']], content: 'Texto ' + i })),
  sign(A, { kind: 1, created_at: now - 1, tags: [['t', 'nostr']], content: `Hola ${npub(ANA)}, mira "https://example.com/x" #nostr` }),
  sign(A, { kind: 1, created_at: now - 2, tags: [['t', 'pan']], content: 'Pan #pan' }),
  sign(A, { kind: 1, created_at: now - 3, tags: [], content: 'Tercera nota' })
];
let relay, site, browser;
before(async () => {
  relay = await startRelay(events);
  const cfg = JSON.stringify({ author: { npub: npub(A) }, relays: [relay.url], site: { layout: 'bento' }, advanced: { cacheDays: 0, timeoutMs: 3000 } });
  site = await serve({ '/config.json': cfg });
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
});
after(async () => { await browser.close(); await site.close(); await relay.close(); });
async function page(o = {}) {
  const ctx = await browser.newContext({ locale: 'es-ES', viewport: o.viewport, colorScheme: o.scheme || 'light', isMobile: !!o.mobile, hasTouch: !!o.mobile });
  await ctx.exposeFunction('testSign', ev => sign(A, ev));
  await ctx.addInitScript(([pk, lang]) => { window.nostr = { getPublicKey: async () => pk, signEvent: async e => window.testSign(e) }; if (lang) localStorage.setItem('mado-admin-lang', JSON.stringify(lang)); }, [A.pk, o.lang || '']);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(String(e)));
  return p;
}

test('menciones: «@Nombre» con enlace a njump.me, el nombre escapado y una sola consulta', async () => {
  const p = await page();
  relay.reqs.length = 0;
  await p.goto(site.url + '#/post/menciones'); await p.waitForSelector('.mado-body a.mado-mention');
  await p.waitForFunction(() => document.querySelector('.mado-body a.mado-mention').textContent === '@Ana Ruiz');
  const links = await p.$$eval('.mado-body a.mado-mention', as => as.map(a => [a.getAttribute('href'), a.textContent]));
  assert.deepEqual(links, [['https://njump.me/' + npub(ANA), '@Ana Ruiz'], ['https://njump.me/' + npub(BAD), '@<img src=x onerror="window.__xss=1">Bad']]);
  assert.equal(await p.$$eval('.mado-body img', i => i.length), 0);
  assert.equal(await p.evaluate(() => window.__xss), undefined);
  const k0 = relay.reqs.filter(f => f.some(x => (x.kinds || []).includes(0) && (x.authors || []).includes(ANA.pk)));
  assert.equal(k0.length, 1, 'una consulta para los nombres');
  assert.deepEqual(p.errs, []);
});

test('Bento: «Últimos artículos» sin las notas; etiquetas una sola vez; resumen de nota sin restos', async () => {
  const p = await page({ viewport: { width: 1280, height: 900 } });
  await p.goto(site.url + '#/'); await p.waitForSelector('.mado-bgridlist');
  assert.equal(await p.$$eval('.mado-bgridlist .mado-bnote', n => n.length), 0);
  const side = await p.$$eval('.mado-bside-note span', s => s.map(x => x.textContent));
  assert.equal(side[0], 'Hola @Ana Ruiz, mira #nostr');
  const p2 = await page(); await p2.goto(site.url + '#/tag/pan'); await p2.waitForSelector('#mado-view .mado-hashtag');
  assert.equal(await p2.$$eval('#mado-view .mado-tags .mado-tag', t => t.length), 0, 'el #pan del texto no se repite como chip');
});

test('icono de tema: luna en claro y sol en oscuro', async () => {
  for (const [scheme, want] of [['light', 'mado-i-moon'], ['dark', 'mado-i-sun']]) {
    const p = await page({ scheme }); await p.goto(site.url + '#/'); await p.waitForSelector('#mado-mode');
    const shown = await p.$$eval('#mado-mode svg', s => s.filter(x => getComputedStyle(x).display !== 'none').map(x => x.getAttribute('class')));
    assert.deepEqual(shown, [want], scheme);
  }
});

test('editor en el móvil: la barra en una sola línea (5 idiomas, 360 px)', async () => {
  for (const lang of ['es', 'ca', 'en', 'it', 'de']) {
    const p = await page({ viewport: { width: 360, height: 700 }, mobile: true, lang });
    await p.goto(site.url + 'admin.html'); await p.click('#l-nip07');
    await p.waitForSelector('#go-articles:not([hidden])'); await p.click('#go-articles');
    await p.click('[data-edit="menciones"]'); await p.waitForSelector('#ed-body');
    const r = await p.$eval('.ed-bar', b => { const ys = [...b.children].filter(c => c.getClientRects().length).map(c => Math.round(c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2)); return { ys: [...new Set(ys)], over: b.scrollWidth > b.clientWidth }; });
    assert.ok(Math.max(...r.ys) - Math.min(...r.ys) <= 2 && !r.over, lang + ' ' + JSON.stringify(r));
  }
});

test('Relés: el aviso de ws:// dice la verdad en http y con localhost', async () => {
  const p = await page({ lang: 'es' });
  await p.goto(site.url + 'admin.html'); await p.click('#l-nip07');
  await p.waitForSelector('#go-articles:not([hidden])'); await p.click('[data-go="relays"]');
  const set = async v => { await p.fill('[data-path=relays]', v); return p.$eval('#relays-ws', b => b.hidden ? '' : b.textContent); };
  assert.equal(await set('ws://127.0.0.1:7777\nwss://nos.lol'), '', 'localhost: sin aviso');
  const t = await set('ws://100.87.77.82:4896');
  assert.match(t, /funciona aquí porque esta página va por http/);
  assert.doesNotMatch(t, /no lo usa aquí/);
});
