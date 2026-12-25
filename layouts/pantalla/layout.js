/* Diseño «Pantalla completa» (0.12): un artículo por pantalla, con la portada a sangre (de borde a
   borde). Sin imagen, un degradado con los colores del artículo. Las notas, en una tarjeta centrada. */
(() => {
  Mado.registerLayout('pantalla', {
    item: (p, ctx) => {
      if (!p.isArticle) return `<div class="mado-fs-note">${ctx.defaultItem(p)}</div>`;
      const bg = p.image ? `<img class="mado-fs-bg" src="${ctx.esc(p.image)}" alt="" loading="lazy">` : `<span class="mado-fs-bg is-gen" style="background:${ctx.gradient(p)}"></span>`;
      const min = ctx.readMin(p);
      return `<article class="mado-fs${p.pinned ? ' is-pinned' : ''}">${bg}<div class="mado-fs-in">
        <span class="mado-fs-k">${p.tags[0] ? ctx.esc(p.tags[0]) + ' · ' : ''}${ctx.date(p)}${min && ctx.cfg.site.showReadingTime ? ' · ' + ctx.T.minRead(min) : ''}</span>
        <h2><a href="${ctx.href(p)}">${ctx.esc(p.title)}</a></h2>
        <p>${ctx.esc(ctx.excerpt(p))}</p></div></article>`;
    },
    list: (items, ctx) => `<div class="mado-fs-list">${items.map(ctx.item).join('')}</div>`
  });
})();
