/* Diseño «Mosaico» (0.12): tarjetas de alturas distintas en columnas. Las portadas generadas cambian
   de alto según el artículo, para que el mosaico no quede en filas. */
(() => {
  const hgt = p => { let h = 0; for (const c of String(p.id || '')) h = (h * 33 + c.charCodeAt(0)) >>> 0; return [130, 170, 220, 260, 150, 200][h % 6]; };
  Mado.registerLayout('mosaico', {
    item: (p, ctx) => {
      if (!p.isArticle) return `<div class="mado-mo-card mado-mo-note">${ctx.defaultItem(p)}</div>`;
      const cv = p.image ? `<img class="mado-mo-img" src="${ctx.esc(p.image)}" alt="" loading="lazy">` : `<span class="mado-mo-img is-gen" style="height:${hgt(p)}px;background:${ctx.gradient(p)}"></span>`;
      return `<article class="mado-mo-card${p.pinned ? ' is-pinned' : ''}"><a class="mado-mo-cv" href="${ctx.href(p)}" tabindex="-1" aria-hidden="true">${cv}</a>
        <div class="mado-mo-in">${p.tags[0] ? `<span class="mado-mo-k">${ctx.esc(p.tags[0])}</span>` : ''}
        <h2><a href="${ctx.href(p)}">${ctx.esc(p.title)}</a></h2>${ctx.meta(p)}${ctx.ix(p)}</div></article>`;
    },
    list: (items, ctx) => `<div class="mado-mo">${items.map(ctx.item).join('')}</div>`
  });
})();
