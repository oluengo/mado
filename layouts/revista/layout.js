/* Diseño «Revista» (0.12): el último artículo, grande y con portada; debajo, columnas de texto
   sin imagen, con una raya de color arriba. Las notas salen como texto en las columnas. */
(() => {
  const bg = (p, ctx) => p.image ? `<img class="mado-rv-img" src="${ctx.esc(p.image)}" alt="" loading="lazy">` : `<span class="mado-rv-img is-gen" style="background:${ctx.gradient(p)}"></span>`;
  const col = (p, ctx) => {
    if (!p.isArticle) return `<div class="mado-rv-col mado-rv-note">${ctx.defaultItem(p)}</div>`;
    return `<article class="mado-rv-col${p.pinned ? ' is-pinned' : ''}">
      ${p.tags[0] ? `<span class="mado-rv-k">${ctx.esc(p.tags[0])}</span>` : ''}
      <h2><a href="${ctx.href(p)}">${ctx.esc(p.title)}</a></h2>
      <p class="mado-excerpt">${ctx.esc(ctx.excerpt(p))}</p>${ctx.meta(p)}${ctx.ix(p)}</article>`;
  };
  Mado.registerLayout('revista', {
    item: col,
    list: (items, ctx) => {
      const i = ctx.page === 1 ? items.findIndex(p => p.isArticle) : -1;
      if (i < 0) return `<div class="mado-rv-cols">${items.map(p => col(p, ctx)).join('')}</div>`;
      const h = items[i], rest = items.filter((_, k) => k !== i);
      return `<a class="mado-rv-lead" href="${ctx.href(h)}">${bg(h, ctx)}
          <span class="mado-rv-lead-body">${h.tags[0] ? `<span class="mado-rv-k">${ctx.esc(h.tags[0])}</span>` : ''}
          <span class="mado-rv-lead-t">${ctx.esc(h.title)}</span>
          <span class="mado-rv-lead-x">${ctx.esc(ctx.excerpt(h))}</span>${ctx.meta(h)}</span></a>
        ${rest.length ? `<div class="mado-rv-cols">${rest.map(p => col(p, ctx)).join('')}</div>` : ''}`;
    }
  });
})();
