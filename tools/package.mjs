#!/usr/bin/env node
// Mado — paquete para alojar en cualquier sitio: dist/mado-<versión>.zip.
// Solo lo necesario para funcionar (web, configuración, visor, temas, diseños, tipografías, assets
// y config.json vacío), más la licencia y los créditos. Sin documentación ni ejemplos.
// Uso: node tools/package.mjs            (desde la raíz del repositorio; Node 18 o más nuevo)
// Lo usa también tools/release.sh («Publicar», .github/workflows/publish.yml) para cada versión.
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { deflateRawSync } from 'node:zlib';

// MADO_ROOT: empaquetar otra copia (p. ej. el commit de una versión anterior); MADO_DIST: dónde dejar el zip.
const ROOT = process.env.MADO_ROOT || new URL('..', import.meta.url).pathname;
const DIST = process.env.MADO_DIST || join(ROOT, 'dist');
const version = (readFileSync(join(ROOT, 'assets/js/core.js'), 'utf8').match(/Mado\.VERSION = '([^']+)'/) || [])[1];
if (!version) { console.error('No se encontró Mado.VERSION en assets/js/core.js'); process.exit(1); }

// Qué entra (rutas desde la raíz). Las carpetas entran enteras, salvo lo de SKIP.
// app/ solo lleva la página que redirige a la portada (el visor se quitó en 0.12.0): al actualizar
// una copia con el zip, sustituye al visor antiguo.
const INCLUDE = ['index.html', 'admin.html', 'admin', 'app', 'assets', 'layouts', 'themes', 'fonts',
  'tools/static.mjs', '.nojekyll', 'LICENSE', 'CREDITS.md'];
const SKIP = [/(^|\/)\.DS_Store$/, /(^|\/)README\.md$/, /^assets\/img\/README\.md$/];
const EMPTY_CONFIG = JSON.stringify({ version: 2, author: { npub: '' } }, null, 2) + '\n';

const files = [];
const walk = p => {
  const abs = join(ROOT, p);
  if (!existsSync(abs)) return;
  if (statSync(abs).isDirectory()) return readdirSync(abs).sort().forEach(n => walk(p + '/' + n));
  const rel = relative(ROOT, abs).split(sep).join('/');
  if (!SKIP.some(r => r.test(rel))) files.push({ name: rel, data: readFileSync(abs) });
};
INCLUDE.forEach(walk);
files.push({ name: 'config.json', data: Buffer.from(EMPTY_CONFIG) });

/* ---------- ZIP (deflate) sin dependencias ---------- */
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const d = new Date(), dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
const locals = [], centrals = []; let offset = 0;
for (const f of files) {
  const name = Buffer.from('mado/' + f.name), comp = deflateRawSync(f.data, { level: 9 }), crc = crc32(f.data);
  const h = Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
  h.writeUInt16LE(dosTime, 10); h.writeUInt16LE(dosDate, 12); h.writeUInt32LE(crc, 14);
  h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(f.data.length, 22); h.writeUInt16LE(name.length, 26);
  locals.push(h, name, comp);
  const c = Buffer.alloc(46);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
  c.writeUInt16LE(dosTime, 12); c.writeUInt16LE(dosDate, 14); c.writeUInt32LE(crc, 16);
  c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(f.data.length, 24); c.writeUInt16LE(name.length, 28);
  c.writeUInt32LE(offset, 42);
  centrals.push(c, name);
  offset += 30 + name.length + comp.length;
}
const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
mkdirSync(DIST, { recursive: true });
const out = join(DIST, `mado-${version}.zip`);
writeFileSync(out, Buffer.concat([...locals, cd, end]));
console.log(`${out} · ${files.length} archivos · ${(statSync(out).size / 1024).toFixed(0)} KB`);
