/* Diseño «Por temas» (0.12): en la portada, una fila desplazable por cada etiqueta (las más usadas),
   con sus artículos; el título de la fila lleva a esa etiqueta. En las demás vistas, una rejilla. */
(() => {
  const card = (p, ctx) => {
    if (!p.isArticle) return `<div class="mado-tm-card mado-tm-note">${ctx.defaultItem(p)}</div>`;
    const cv = p.image ? `<img class="mado-tm-img" src="${ctx.esc(p.image)}" alt="" loading="lazy">` : `<span class="mado-tm-img is-gen" style="background:${ctx.gradient(p)}"></span>`;
    return `<article class="mado-tm-card"><a href="${ctx.href(p)}" tabindex="-1" aria-hidden="true">${cv}</a>
      <h3><a href="${ctx.href(p)}">${ctx.esc(p.title)}</a></h3><span class="mado-tm-d">${ctx.date(p)}</span></article>`;
  };
  Mado.registerLayout('temas', {
    item: card,
    options: { pinFirst: false },
    list: (items, ctx) => {
      if (!ctx.home || ctx.page !== 1) return `<div class="mado-tm-grid">${items.map(p => card(p, ctx)).join('')}</div>`;
      const all = ctx.all().filter(p => p.isArticle), used = new Set();
      const rows = ctx.topTags(8).map(([t]) => {
        const list = all.filter(p => p.tags.includes(t)).slice(0, 12);
        list.forEach(p => used.add(p.id));
        return list.length ? `<section class="mado-tm-row"><h2><a href="${ctx.tagHref(t)}">${ctx.esc(t)} <span aria-hidden="true">→</span></a></h2>
          <div class="mado-tm-rail">${list.map(p => card(p, ctx)).join('')}</div></section>` : '';
      }).join('');
      const rest = items.filter(p => !used.has(p.id));
      return (rows || '') + (rest.length ? `<section class="mado-tm-row"><h2>${ctx.esc(ctx.T.bLatest || '')}</h2><div class="mado-tm-rail">${rest.map(p => card(p, ctx)).join('')}</div></section>` : '');
    }
  });
})();
