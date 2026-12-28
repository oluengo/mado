/* Mado — página de configuración dentro de una instancia (p. ej. /blog/admin/).
   Carga admin.html desde donde está publicado Mado y la monta aquí, así siempre está al día.
   La carpeta de la web va en data-site del <script> (p. ej. '../'); antes, en window.MADO_SITE. */
(async function () {
'use strict';
/* ---------- Copias propias (MAD-008) ----------
   El código publicado en oluengo.github.io/mado/ solo funciona en ese dominio (el blog de su autor).
   Si otra web lo carga desde allí, no arranca y explica cómo tener una copia propia. En una copia
   propia (fork o zip) el código se sirve desde otro dominio y esto no hace nada. */
const MADO_HOME = 'oluengo.github.io';
const madoLocked = src => {
  let host = ''; try { host = new URL(src || '', location.href).hostname; } catch {}
  if (host !== MADO_HOME || location.hostname === MADO_HOME) return false;
  const L = {
    es: ['Esta web carga Mado desde otro sitio. Descarga tu propia copia', 'Descargar Mado'],
    ca: ["Aquest web carrega Mado des d'un altre lloc. Descarrega la teva pròpia còpia", 'Descarregar Mado'],
    en: ['This website loads Mado from another site. Download your own copy', 'Download Mado'],
    it: ['Questo sito carica Mado da un altro sito. Scarica la tua copia', 'Scarica Mado'],
    de: ['Diese Website lädt Mado von einer anderen Seite. Lade deine eigene Kopie herunter', 'Mado herunterladen']
  };
  const t = L[(navigator.language || 'en').slice(0, 2).toLowerCase()] || L.en;
  const show = () => { document.body.innerHTML = `<div style="max-width:520px;margin:15vh auto;padding:24px;font:16px/1.5 system-ui,sans-serif;color:#1d1d1f"><p>${t[0]}.</p><p><a href="https://github.com/oluengo/mado/releases/latest" style="color:#7b3fe4">${t[1]} →</a></p></div>`; };
  if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  return true;
};
if (madoLocked(document.currentScript.src)) return;
  if (document.currentScript.dataset.site && window.MADO_SITE == null) window.MADO_SITE = document.currentScript.dataset.site;
  // data-page: la página del blog si no es index.html (en oluengo.github.io/mado/ la portada es la web del proyecto).
  if (document.currentScript.dataset.page && window.MADO_PAGE == null) window.MADO_PAGE = document.currentScript.dataset.page;
  const base = new URL('../../', document.currentScript.src).href; // …/mado/
  const fail = t => { document.body.innerHTML = '<p style="font:15px system-ui;padding:24px">' + t + '</p>'; };
  let html;
  try { const r = await fetch(base + 'admin.html', { cache: 'no-store' }); if (!r.ok) throw 0; html = await r.text(); }
  catch { return fail('Mado: admin.html not found at ' + base); }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const abs = (el, attr) => { const v = el.getAttribute(attr); if (v && !/^([a-z]+:|\/\/|#|data:)/i.test(v)) el.setAttribute(attr, new URL(v, base).href); };
  doc.querySelectorAll('[src]').forEach(el => abs(el, 'src'));
  doc.querySelectorAll('link[href]').forEach(el => abs(el, 'href'));
  document.title = doc.title;
  doc.head.querySelectorAll('style, link').forEach(el => document.head.appendChild(document.importNode(el, true)));
  const scripts = [...doc.body.querySelectorAll('script')].map(s => s.src);
  doc.body.querySelectorAll('script').forEach(s => s.remove());
  document.body.innerHTML = doc.body.innerHTML;
  for (const src of scripts) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.body.appendChild(s); });
})();
