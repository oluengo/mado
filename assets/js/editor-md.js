/* Mado — paso de Markdown a HTML y de vuelta, para el editor visual (MAD-010).
   Se escribe tal como se verá, pero lo que se guarda y se publica es Markdown (NIP-23).
   - md → html: marked (con saltos de línea simples respetados) y DOMPurify; sin ellos, un respaldo sencillo.
   - html → md: recorre los bloques que el editor sabe hacer (párrafos, títulos, citas, listas, código,
     separadores, imágenes) y el formato en línea (negrita, cursiva, código, enlaces, tachado).
   Un salto de línea dentro de un párrafo (Mayús+Intro) se guarda como salto «duro» de Markdown
   (dos espacios y salto), que entienden todas las apps. */
(function () {
'use strict';
const M = window.MadoMd = {};

/* ---------- Markdown → HTML ---------- */
// Direcciones que se conservan en enlaces e imágenes: las de DOMPurify y además nostr: (MAD-013).
M.URI_OK = /^(?:(?:(?:f|ht)tps?|mailto|tel|nostr):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i;
M.toHtml = src => {
  const s = String(src || '').replace(/\r\n?/g, '\n');
  if (!s.trim()) return '<p><br></p>';
  if (window.marked && window.DOMPurify) {
    const html = window.marked.parse(s, { breaks: true, gfm: true });
    return window.DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'script', 'iframe', 'form', 'input'], FORBID_ATTR: ['style', 'id'], ALLOWED_URI_REGEXP: M.URI_OK });
  }
  // Respaldo (sin conexión a la CDN): párrafos y saltos, sin formato.
  const e = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return s.split(/\n{2,}/).map(b => `<p>${e(b).replace(/\n/g, '<br>')}</p>`).join('');
};

/* ---------- HTML → Markdown ---------- */
const URL_RE = /(https?:\/\/[^\s<>()]+|nostr:[a-z0-9]+)/gi;
// Escapa lo que Markdown leería como formato; las direcciones se dejan tal cual.
const escText = t => t.split(URL_RE).map((part, i) => i % 2 ? part : part
  .replace(/\\(?=[!-\/:-@[-`{-~])/g, '\\\\')                       // \ delante de un signo
  .replace(/`/g, '\\`')
  .replace(/\*(?=\S)|(?<=\S)\*/g, '\\*')                            // * pegado a texto (no «1 * 2»)
  .replace(/(^|[^\p{L}\p{N}])_(?=\S)|(?<=\S)_(?=[^\p{L}\p{N}]|$)/gu, (m, a) => (a || '') + '\\_') // _x_, no nombre_largo
  .replace(/~~/g, '\\~\\~')
  .replace(/\](?=[(\[:])/g, '\\]')                                  // [texto](…) que no es enlace
).join('');
// Al principio de una línea, lo que abriría un bloque (#, >, -, +, 1.) se escapa.
const escLineStart = t => t.replace(/^(\s*)(#{1,6}\s|>|[-+]\s|\d+[.)]\s)/gm, (m, sp, k) => sp + '\\' + k);

// Destino y título de enlaces e imágenes: [texto](destino "título").
const dest = u => u.replace(/\)/g, '%29').replace(/\s/g, '%20');
const ttl = n => { const t = (n.getAttribute('title') || '').trim(); return t ? ' "' + t.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"' : ''; };
function inline(node) {
  let out = '';
  node.childNodes.forEach(n => {
    if (n.nodeType === 3) { out += escText(n.nodeValue.replace(/\u00a0/g, ' ').replace(/\s*\n\s*/g, ' ')); return; }
    if (n.nodeType !== 1) return;
    const tag = n.nodeName, inner = () => inline(n);
    switch (tag) {
      case 'BR': out += '  \n'; break;
      case 'STRONG': case 'B': { const x = inner(); out += x.trim() ? wrap(x, '**') : x; break; }
      case 'EM': case 'I': { const x = inner(); out += x.trim() ? wrap(x, '*') : x; break; }
      case 'S': case 'DEL': case 'STRIKE': { const x = inner(); out += x.trim() ? wrap(x, '~~') : x; break; }
      case 'CODE': { const t = n.textContent; const f = t.includes('`') ? '``' : '`'; out += f + (f.length > 1 ? ' ' + t + ' ' : t) + f; break; }
      case 'A': {
        const href = (n.getAttribute('href') || '').trim(), txt = inner();
        if (!href) out += txt;
        else if (n.textContent.trim() === href || n.textContent.trim() === href.replace(/^https?:\/\//, '')) out += href;
        else out += `[${txt}](${dest(href)}${ttl(n)})`;
        break;
      }
      case 'IMG': { const src = n.getAttribute('src') || ''; if (src) out += `![${(n.getAttribute('alt') || '').replace(/[[\]]/g, '')}](${dest(src)}${ttl(n)})`; break; }
      default: out += inner();
    }
  });
  return out;
}
// **  negrita  ** no es Markdown válido: los espacios van fuera de las marcas.
const wrap = (x, m) => { const a = x.match(/^\s*/)[0], b = x.match(/\s*$/)[0]; return a + m + x.trim() + m + b; };

function list(node, depth) {
  const ordered = node.nodeName === 'OL'; let i = +(node.getAttribute('start') || 1);
  const pad = '   '.repeat(depth), lines = [];
  [...node.children].filter(li => li.nodeName === 'LI').forEach(li => {
    const mark = ordered ? (i++) + '. ' : '- ';
    let text = '', subs = '';
    li.childNodes.forEach(c => {
      if (c.nodeType === 1 && (c.nodeName === 'UL' || c.nodeName === 'OL')) subs += '\n' + list(c, depth + 1);
      else if (c.nodeType === 1 && c.nodeName === 'P') text += (text ? '  \n' : '') + inline(c);
      else { const tmp = document.createElement('span'); tmp.appendChild(c.cloneNode(true)); text += inline(tmp); }
    });
    lines.push(pad + mark + escLineStart(text.trim()).replace(/\n/g, '\n' + pad + '   ') + subs);
  });
  return lines.join('\n');
}

function block(n) {
  if (n.nodeType === 3) { const t = n.nodeValue.trim(); return t ? escLineStart(escText(t)) : ''; }
  if (n.nodeType !== 1) return '';
  switch (n.nodeName) {
    case 'H1': case 'H2': case 'H3': case 'H4': case 'H5': case 'H6': {
      const t = inline(n).replace(/ {2}\n/g, ' ').trim(); return t ? '#'.repeat(+n.nodeName[1]) + ' ' + t : '';
    }
    case 'BLOCKQUOTE': {
      const inner = blocks(n); return inner ? inner.split('\n').map(l => l ? '> ' + l : '>').join('\n') : '';
    }
    case 'UL': case 'OL': return list(n, 0);
    case 'PRE': {
      const t = n.textContent.replace(/\n$/, ''), f = t.includes('```') ? '~~~' : '```';
      const c = n.querySelector('code'), lang = c && ((c.className || '').match(/language-([\w+#.-]+)/) || [])[1];
      return f + (lang || '') + '\n' + t + '\n' + f;
    }
    case 'HR': return '---';
    case 'TABLE': {
      // Tablas (GFM): se conservan si vienen de otra app; el editor no las crea.
      const rows = [...n.querySelectorAll('tr')].map(tr => [...tr.children].map(c => inline(c).replace(/ {2}\n/g, ' ').replace(/\|/g, '\\|').trim()));
      if (!rows.length) return '';
      const w = Math.max(...rows.map(r => r.length)), fill = r => r.concat(Array(w - r.length).fill(''));
      const line = r => '| ' + fill(r).join(' | ') + ' |';
      return [line(rows[0]), '|' + ' --- |'.repeat(w), ...rows.slice(1).map(line)].join('\n');
    }
    case 'IMG': return inline({ childNodes: [n] });
    case 'FIGURE': return blocks(n);
    case 'DIV': case 'SECTION': case 'ARTICLE': {
      // Bloques genéricos (p. ej. lo que crean algunos navegadores al pulsar Intro): como párrafos.
      const hasBlock = [...n.children].some(c => /^(P|H[1-6]|UL|OL|BLOCKQUOTE|PRE|HR|DIV|FIGURE)$/.test(c.nodeName));
      if (hasBlock) return blocks(n);
      const t = inline(n).replace(/ {2}\n$/, '').trim(); return t ? escLineStart(t) : '';
    }
    default: {
      // Un párrafo con bloques dentro (puede pasar al editar): se leen sus bloques.
      if ([...n.children].some(c => /^(P|H[1-6]|UL|OL|BLOCKQUOTE|PRE|HR|DIV|FIGURE)$/.test(c.nodeName))) return blocks(n);
      const t = inline(n).replace(/(?: {2}\n)+$/, '').trim(); return t ? escLineStart(t) : '';
    }
  }
}
function blocks(root) {
  const parts = []; let run = null;
  // Texto y elementos en línea sueltos (sin párrafo) se juntan en un párrafo.
  const flush = () => { if (run) { const t = block(run); if (t) parts.push(t); run = null; } };
  root.childNodes.forEach(n => {
    const isInline = n.nodeType === 3 || (n.nodeType === 1 && !/^(P|H[1-6]|UL|OL|BLOCKQUOTE|PRE|HR|DIV|FIGURE|SECTION|ARTICLE|TABLE)$/.test(n.nodeName));
    if (isInline) { if (!run) run = document.createElement('p'); run.appendChild(n.cloneNode(true)); return; }
    flush();
    const t = block(n); if (t) parts.push(t);
  });
  flush();
  return parts.join('\n\n');
}
// ¿Se pierde algo al abrir y guardar sin tocar nada? (MAD-013) Se compara cómo se ve el original
// con cómo se vería lo que guardaría el editor. Además, HTML suelto y notas al pie, que nunca se conservan.
const norm = h => h.replace(/\s+/g, ' ').replace(/> </g, '><').trim();
M.unsupported = src => {
  src = String(src || '');
  if (/<\/?[a-z][\w-]*[\s>\/]/i.test(src.replace(/```[\s\S]*?```|`[^`\n]*`/g, '')) || /\[\^[^\]]+\]/.test(src)) return true;
  if (!window.marked || !window.DOMPurify || !src.trim()) return false;
  const d = document.createElement('div'); d.innerHTML = M.toHtml(src);
  return norm(M.toHtml(M.toMd(d))) !== norm(d.innerHTML);
};
M.toMd = el => blocks(el).replace(/\n{3,}/g, '\n\n').trim() + '\n';
})();
