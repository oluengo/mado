#!/usr/bin/env node
/* Mado — archivos estáticos para fuera de Nostr (Node 22 o más nuevo, sin dependencias):
   - feed.xml: canal RSS con los últimos artículos (NIP-23; sin notas). Se puede desactivar
     en la configuración (Ajustes › Avanzado › «Canal RSS»).
   - p/<slug>/index.html: una página mínima por artículo con título, imagen y resumen (Open Graph y
     Twitter Card), para que al compartir el enlace se vea la tarjeta del artículo. Lleva al blog.
   - p/index.json: qué artículos tienen página y si hay canal (el blog lo lee para enlazarlos).
   Lee la configuración como el blog (config.json, <meta name="mado-npub">, NIP-05 y la configuración
   firmada en Nostr) y comprueba la firma de cada evento.

   Uso:  node tools/static.mjs --dir <carpeta de la web> --url <dirección pública de la web>
         node tools/static.mjs --dir . --url https://usuario.github.io/mado/
   --dir: donde están index.html y config.json (de serie, la carpeta actual).
   --url: la dirección pública (con / al final). Si falta, se usa site.url de la configuración.
   Lo lanza .github/workflows/static.yml cada pocas horas; en otro alojamiento, a mano o con cron. */
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = {};
for (let i = 2; i < process.argv.length; i++) { const m = /^--([a-z]+)(?:=(.*))?$/.exec(process.argv[i]); if (m) args[m[1]] = m[2] != null ? m[2] : process.argv[++i]; }
const DIR = args.dir || '.';
const log = (...m) => console.log('mado-static:', ...m);
const readOr = (p, d) => { try { return readFileSync(p, 'utf8'); } catch { return d; } };

// El código de Mado (core.js y el verificador de firmas) está junto a este archivo o en la web.
const codeDir = [join(HERE, '..'), DIR].find(d => existsSync(join(d, 'assets/js/core.js')));
if (!codeDir) { console.error('mado-static: no se encuentra assets/js/core.js'); process.exit(1); }

const indexHtml = readOr(join(DIR, 'index.html'), '');
let fileCfg = {}; try { fileCfg = JSON.parse(readOr(join(DIR, 'config.json'), '{}')); } catch {}
let url = args.url || process.env.MADO_URL || (fileCfg.site && fileCfg.site.url) || '';
if (url && !url.endsWith('/')) url += '/';
if (!/^https?:\/\//.test(url)) { console.error('mado-static: falta --url (la dirección pública de la web)'); process.exit(1); }

/* ---------- core.js en un entorno mínimo de navegador ---------- */
const mem = new Map();
const metaNpub = (indexHtml.match(/<meta\s+name=["']mado-npub["']\s+content=["']([^"']*)["']/i) || [])[1] || '';
const sandbox = {
  console, crypto, fetch, WebSocket, URL, URLSearchParams, TextEncoder, TextDecoder, setTimeout, clearTimeout, Promise,
  location: new URL(url),
  document: { currentScript: null, querySelector: s => /mado-npub/.test(s) && metaNpub ? { content: metaNpub } : null },
  localStorage: { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k), get length() { return mem.size; } },
  MADO_CONFIG: fileCfg
};
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const f of ['assets/js/vendor/nostr-verify.js', 'assets/js/core.js']) vm.runInContext(readFileSync(join(codeDir, f), 'utf8'), sandbox, { filename: f });
const Mado = sandbox.Mado;
if (!Mado) { console.error('mado-static: no se pudo cargar core.js'); process.exit(1); }

/* ---------- Datos ---------- */
const cfg = await Mado.loadConfig();
let pk; try { pk = Mado.npubToHex(cfg.author.npub); } catch { log('sin npub: no hay nada que generar.'); process.exit(0); }
const T = cfg.advanced.timeoutMs || 7000;
const events = (await Mado.fetchMany(cfg.relays, { authors: [pk], kinds: [30023, 5] }, cfg.content.maxPosts || 300, T)).filter(e => e.pubkey === pk);
const profEv = (await Mado.query(cfg.relays, { authors: [pk], kinds: [0], limit: 3 }, { timeout: T })).filter(e => e.pubkey === pk).sort((a, b) => b.created_at - a.created_at)[0];
let profile = {}; try { profile = profEv ? JSON.parse(profEv.content) : {}; } catch {}
if (!events.some(e => e.kind === 30023)) { log('no llegó ningún artículo de los relays: no se cambia nada.'); process.exit(0); }

const deleted = Mado.deletions(events, pk), latest = new Map();
for (const e of events) {
  if (e.kind !== 30023 || deleted.has(e)) continue;
  const d = Mado.tag(e, 'd'); if (!d) continue;
  const o = latest.get(d); if (!o || e.created_at > o.created_at) latest.set(d, e);
}
// Nombres de las menciones (MAD-018), para que los resúmenes digan «@Nombre»: una sola consulta.
const mkeys = [...new Set([...latest.values()].flatMap(e => Mado.mentionKeys(e.content)))].slice(0, 150);
if (mkeys.length) {
  const metas = await Mado.query(cfg.relays, { kinds: [0], authors: mkeys }, { timeout: T });
  metas.filter(m => mkeys.includes(m.pubkey)).sort((a, b) => a.created_at - b.created_at).forEach(m => { try { const j = JSON.parse(m.content); Mado.profiles[m.pubkey] = { name: j.name, display_name: j.display_name }; } catch {} });
}
// Los mismos filtros de etiquetas que la web.
const c = cfg.content, inc = c.includeTags.map(Mado.normTag).filter(Boolean), exc = c.excludeTags.map(Mado.normTag).filter(Boolean);
const tagsOf = e => [...new Set(e.tags.filter(t => t[0] === 't' && t[1]).map(t => Mado.normTag(t[1])))];
const posts = [...latest.values()].filter(e => {
  const tg = tagsOf(e);
  if (exc.some(t => tg.includes(t))) return false;
  if (inc.length) return c.tagMode === 'all' ? inc.every(t => tg.includes(t)) : inc.some(t => tg.includes(t));
  return true;
}).map(e => {
  const content = e.content || '';
  const plain = Mado.stripMd(content);
  const n = cfg.site.excerptLength || 220;
  return {
    e, d: Mado.tag(e, 'd'), title: Mado.tag(e, 'title') || plain.slice(0, 80) || 'Untitled',
    summary: Mado.mentionText(Mado.tag(e, 'summary')) || (plain.length > n ? plain.slice(0, n).replace(/\s+\S*$/, '') + '…' : plain),
    image: Mado.tag(e, 'image') || '', date: +Mado.tag(e, 'published_at') || e.created_at, tags: tagsOf(e)
  };
}).sort((a, b) => b.date - a.date);
if (!c.kinds.includes(30023)) posts.length = 0; // la web no enseña artículos

/* ---------- Páginas por artículo (p/<slug>/) ---------- */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const siteTitle = cfg.site.title || profile.display_name || profile.name || 'Blog';
const siteImage = cfg.site.logo || (cfg.site.useProfile !== false && profile.picture) || '';
const abs = u => { try { return u ? new URL(u, url).href : ''; } catch { return ''; } };
const lang = cfg.site.lang && cfg.site.lang !== 'auto' ? cfg.site.lang : '';
const pDir = join(DIR, 'p');
let prev = {}, prevMissing = {};
try { const j = JSON.parse(readOr(join(pDir, 'index.json'), '{}')); prev = j.posts || {}; prevMissing = j.missing || {}; } catch {}
const slugify = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const used = new Set(), slugs = {};
// Se conserva el slug de cada artículo entre ejecuciones (los enlaces compartidos no cambian).
for (const p of posts) if (prev[p.d] && !used.has(prev[p.d])) { slugs[p.d] = prev[p.d]; used.add(prev[p.d]); }
for (const p of posts) {
  if (slugs[p.d]) continue;
  const base = slugify(p.d) || slugify(p.title) || 'post';
  let s = base, i = 2; while (used.has(s)) s = `${base}-${i++}`;
  slugs[p.d] = s; used.add(s);
}
const page = p => {
  const link = `${url}p/${slugs[p.d]}/`, target = `../../#/post/${encodeURIComponent(p.d)}`, img = abs(p.image) || abs(siteImage);
  return `<!doctype html>
<html${lang ? ` lang="${esc(lang)}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)} · ${esc(siteTitle)}</title>
<meta name="description" content="${esc(p.summary)}">
<link rel="canonical" href="${esc(link)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="${esc(siteTitle)}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.summary)}">
<meta property="og:url" content="${esc(link)}">
${img ? `<meta property="og:image" content="${esc(img)}">\n` : ''}<meta property="article:published_time" content="${new Date(p.date * 1000).toISOString()}">
${p.tags.map(t => `<meta property="article:tag" content="${esc(t)}">`).join('\n')}
<meta name="twitter:card" content="${img ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(p.title)}">
<meta name="twitter:description" content="${esc(p.summary)}">
${img ? `<meta name="twitter:image" content="${esc(img)}">\n` : ''}<meta http-equiv="refresh" content="0; url=${esc(target)}">
<script>location.replace(${JSON.stringify(target)})</script>
</head>
<body><p><a href="${esc(target)}">${esc(p.title)}</a></p></body>
</html>
`;
};
mkdirSync(pDir, { recursive: true });
for (const p of posts) {
  mkdirSync(join(pDir, slugs[p.d]), { recursive: true });
  writeFileSync(join(pDir, slugs[p.d], 'index.html'), page(p));
}
// Páginas de artículos que ya no salen (MAD-015). Se borran si el artículo se borró (kind 5) o
// llegó pero los filtros lo dejan fuera. Si solo no ha llegado (un relé que no contesta), la página
// se conserva, y se borra cuando falta tres pasadas seguidas.
const arrived = new Set(events.filter(e => e.kind === 30023).map(e => Mado.tag(e, 'd')).filter(Boolean));
const deletedD = new Set(events.filter(e => e.kind === 5).flatMap(e => e.tags.filter(t => t[0] === 'a' && String(t[1]).startsWith(`30023:${pk}:`)).map(t => String(t[1]).slice(`30023:${pk}:`.length))));
for (const e of events) if (e.kind === 30023 && deleted.has(e) && !latest.has(Mado.tag(e, 'd'))) deletedD.add(Mado.tag(e, 'd'));
const missing = {};
for (const [d, sl] of Object.entries(prev)) {
  if (slugs[d] || !/^[a-z0-9-]+$/.test(sl) || used.has(sl)) continue;
  const n = (+prevMissing[d] || 0) + 1;
  if (!deletedD.has(d) && !arrived.has(d) && n < 3) { slugs[d] = sl; used.add(sl); missing[d] = n; continue; }
  if (existsSync(join(pDir, sl))) rmSync(join(pDir, sl), { recursive: true });
}
if (Object.keys(missing).length) log(`sin llegar (se conserva su página): ${Object.entries(missing).map(([d, n]) => `${d} (${n}/3)`).join(', ')}`);

/* ---------- Canal RSS ---------- */
const feedOn = !cfg.feed || cfg.feed.enabled !== false;
const feedPath = join(DIR, 'feed.xml');
if (feedOn) {
  const items = posts.slice(0, Math.max(1, +(cfg.feed && cfg.feed.items) || 20));
  const rfc = t => new Date(t * 1000).toUTCString();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${esc(siteTitle)}</title>
<link>${esc(url)}</link>
<description>${esc(cfg.site.description || profile.about || siteTitle)}</description>
${lang ? `<language>${esc(lang)}</language>\n` : ''}<atom:link href="${esc(url)}feed.xml" rel="self" type="application/rss+xml"/>
<generator>Mado ${esc(Mado.VERSION)}</generator>
${items[0] ? `<lastBuildDate>${rfc(items[0].date)}</lastBuildDate>\n` : ''}${abs(siteImage) ? `<image><url>${esc(abs(siteImage))}</url><title>${esc(siteTitle)}</title><link>${esc(url)}</link></image>\n` : ''}${items.map(p => `<item>
<title>${esc(p.title)}</title>
<link>${esc(`${url}p/${slugs[p.d]}/`)}</link>
<guid isPermaLink="false">${esc(Mado.naddr(30023, pk, p.d))}</guid>
<pubDate>${rfc(p.date)}</pubDate>
<description>${esc(p.summary)}</description>
${p.tags.map(t => `<category>${esc(t)}</category>`).join('\n')}${p.tags.length ? '\n' : ''}${abs(p.image) ? `<enclosure url="${esc(abs(p.image))}" length="0" type="image/${(/\.(png|gif|webp|avif)(\?|$)/i.exec(p.image) || [, 'jpeg'])[1].toLowerCase()}"/>\n` : ''}</item>`).join('\n')}
</channel>
</rss>
`;
  writeFileSync(feedPath, xml);
} else if (existsSync(feedPath)) rmSync(feedPath);

writeFileSync(join(pDir, 'index.json'), JSON.stringify({ feed: feedOn, posts: slugs, ...(Object.keys(missing).length ? { missing } : {}) }, null, 1) + '\n');
log(`${posts.length} artículos · ${feedOn ? 'feed.xml' : 'sin canal RSS'} · p/ (${readdirSync(pDir).length - 1} páginas)`);
process.exit(0);
