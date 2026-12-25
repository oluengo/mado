/* Diseño «Índice» (0.12): agrupado por años, solo títulos, con la fecha al margen. */
(() => {
  const loc = ctx => ((window.MADO_I18N || {}).LOCALES || {})[ctx.lang] || 'es-ES';
  const row = (p, ctx) => {
    const d = new Date(p.date * 1000).toLocaleDateString(loc(ctx), { day: 'numeric', month: 'short' });
    const t = p.isArticle ? p.title : (Mado.stripMd(p.content).slice(0, 90) || '…');
    return `<a class="mado-idx-row${p.pinned ? ' is-pinned' : ''}" href="${ctx.href(p)}"><span class="mado-idx-t">${p.pinned ? '★ ' : ''}${ctx.esc(t)}</span><span class="mado-idx-dots" aria-hidden="true"></span><time datetime="${new Date(p.date * 1000).toISOString()}">${ctx.esc(d)}</time></a>`;
  };
  Mado.registerLayout('indice', {
    item: row,
    list: (items, ctx) => {
      let out = '', y = '';
      items.forEach(p => { const yy = String(new Date(p.date * 1000).getFullYear()); if (yy !== y) { out += `${y ? '</div>' : ''}<h2 class="mado-idx-year">${yy}</h2><div class="mado-idx-group">`; y = yy; } out += row(p, ctx); });
      return `<div class="mado-idx">${out}${y ? '</div>' : ''}</div>`;
    }
  });
})();
