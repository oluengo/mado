/* Diseño «Partido» (0.12): la tarjeta del autor, fija a un lado y en color; los artículos al otro,
   con miniatura (una portada generada si no tienen imagen). En pantallas estrechas, la tarjeta arriba. */
(() => {
  const thumb = (p, ctx) => p.image ? `<img class="mado-pt-thumb" src="${ctx.esc(p.image)}" alt="" loading="lazy">` : `<span class="mado-pt-thumb is-gen" style="background:${ctx.gradient(p)}"></span>`;
  Mado.registerLayout('partido', {
    shell: p => `<div class="mado-wrap mado-pt">
      <aside class="mado-pt-card"><header class="mado-header"><div class="mado-top">${p.brand}${p.tools}</div>${p.nav}${p.search}</header></aside>
      <div class="mado-pt-main">${p.main}${p.footer}</div></div>`,
    item: (p, ctx) => {
      if (!p.isArticle) return ctx.defaultItem(p);
      return `<article class="mado-pt-item${p.pinned ? ' is-pinned' : ''}"><div class="mado-pt-body">
          <span class="mado-pt-k">${p.tags[0] ? ctx.esc(p.tags[0]) + ' · ' : ''}${ctx.date(p)}</span>
          <h2><a href="${ctx.href(p)}">${ctx.esc(p.title)}</a></h2>
          <p class="mado-excerpt">${ctx.esc(ctx.excerpt(p))}</p>${ctx.ix(p)}</div>
        <a href="${ctx.href(p)}" tabindex="-1" aria-hidden="true">${thumb(p, ctx)}</a></article>`;
    },
    list: (items, ctx) => `<div class="mado-list mado-pt-list">${items.map(ctx.item).join('')}</div>`
  });
})();
