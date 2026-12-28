/* Diseño «Bento» (0.12): barra superior flotante y, en la portada, bloques de distinto tamaño:
   el artículo destacado a lo grande, una tarjeta de perfil y las últimas notas (o los temas).
   Debajo, los temas y una rejilla de tarjetas con portada (generada si el artículo no tiene). */
(() => {
  const cover = (p, ctx, cls) => p.image
    ? `<img class="${cls}" src="${ctx.esc(p.image)}" alt="" loading="lazy">`
    : `<span class="${cls} is-gen" style="background:${ctx.gradient(p)}"></span>`;
  const label = (p, ctx) => p.tags.length ? `<span class="mado-blabel">${ctx.esc(p.tags[0])}</span>` : '';

  function card(p, ctx) {
    if (!p.isArticle) return `<div class="mado-bcard mado-bnote">${ctx.defaultItem(p)}</div>`;
    return `<article class="mado-bcard mado-bpost${p.pinned ? ' is-pinned' : ''}">
      <a class="mado-bcover" href="${ctx.href(p)}" tabindex="-1" aria-hidden="true">${cover(p, ctx, 'mado-bimg')}</a>
      <div class="mado-bbody">${label(p, ctx)}
        <h2><a class="mado-bstretch" href="${ctx.href(p)}">${ctx.esc(p.title)}</a></h2>
        ${ctx.meta(p)}
        <p class="mado-excerpt">${ctx.esc(ctx.excerpt(p))}</p>
        ${ctx.ix ? ctx.ix(p) : ''}
      </div></article>`;
  }

  function hero(p, ctx) {
    const T = ctx.T;
    return `<article class="mado-bhero${p.image ? ' has-img' : ''}">
      ${cover(p, ctx, 'mado-bhero-bg')}
      <div class="mado-bhero-rings" aria-hidden="true"><i></i><i></i></div>
      <div class="mado-bhero-body">
        <span class="mado-bbadge">${p.pinned ? T.pinned : T.bFeatured}${p.tags[0] ? ' · #' + ctx.esc(p.tags[0]) : ''}</span>
        <h2><a class="mado-bstretch" href="${ctx.href(p)}">${ctx.esc(p.title)}</a></h2>
        <p class="mado-bhero-ex">${ctx.esc(ctx.excerpt(p))}</p>
        ${ctx.meta(p)}
      </div></article>`;
  }

  function profile(ctx) {
    const T = ctx.T, pr = ctx.profile(), npub = ctx.npub();
    const name = pr.display_name || pr.name || ctx.title() || npub.slice(0, 14) + '…';
    const about = (pr.about || '').split('\n').filter(Boolean)[0] || '';
    return `<section class="mado-bcard mado-bprofile">
      <div class="mado-bprofile-top">
        <img class="mado-bavatar" src="${ctx.esc(pr.picture || Mado.DEFAULT_AVATAR)}" alt="" data-fallback="ostrich">
        <div><strong class="mado-bname">${ctx.esc(name)}</strong>${pr.nip05 ? `<span class="mado-bnip">${ctx.esc(pr.nip05.replace(/^_@/, ''))}</span>` : ''}</div>
      </div>
      ${about ? `<p class="mado-babout">${ctx.esc(about.slice(0, 220))}</p>` : ''}
      <div class="mado-bprofile-act">
        <a class="mado-btn mado-primary" href="https://njump.me/${npub}" target="_blank" rel="noopener">${T.bFollow}</a>
        ${ctx.cfg.nav.showAbout && pr.about ? `<a class="mado-btn" href="#/about">${T.about}</a>` : ''}
      </div></section>`;
  }

  function side(ctx) {
    const T = ctx.T, notes = ctx.notes(2);
    if (notes.length) return `<section class="mado-bcard mado-bside"><h3 class="mado-bside-h">${T.bNotes}</h3>${notes.map(n =>
      `<a class="mado-bside-note" href="${ctx.href(n)}"><span>${ctx.esc(Mado.stripMd(n.content).slice(0, 150))}</span><small>${ctx.date(n)}</small></a>`).join('')}</section>`;
    const tags = ctx.topTags(10);
    if (!tags.length) return '';
    return `<section class="mado-bcard mado-bside"><h3 class="mado-bside-h">${T.bTopics}</h3><div class="mado-tagcloud">${tags.map(([t, n]) =>
      `<a class="mado-tag" href="${ctx.tagHref(t)}">#${ctx.esc(t)} <span>${n}</span></a>`).join('')}</div></section>`;
  }

  const grid = (list, ctx) => list.length ? `<div class="mado-bgridlist">${list.map(p => card(p, ctx)).join('')}</div>` : '';

  Mado.registerLayout('bento', {
    shell: p => `<div class="mado-wrap mado-bento">
      <header class="mado-header mado-bar"><div class="mado-top">${p.brand}${p.nav}<div class="mado-bar-end">${p.search}${p.tools}</div></div></header>
      ${p.main}${p.footer}</div>`,
    item: card,
    list: (items, ctx) => {
      if (!ctx.home || ctx.page !== 1 || !items.length) return grid(items, ctx);
      const i = items.findIndex(p => p.isArticle);
      if (i < 0) return grid(items, ctx);
      const s = side(ctx), tags = ctx.topTags(8), h = items[i];
      // Con el bloque «Notas» puesto, «Últimos artículos» lleva solo artículos (MAD-017): las notas ya salen al lado.
      const rest = items.filter((p, k) => k !== i && (p.isArticle || s.indexOf('mado-bside-note') < 0));
      return `<section class="mado-bgrid${s ? '' : ' no-side'}">${hero(h, ctx)}${profile(ctx)}${s}</section>
        ${tags.length && s.indexOf('mado-tagcloud') < 0 ? `<nav class="mado-btopics" aria-label="${ctx.T.bTopics}"><span>${ctx.T.bTopics}</span>${tags.map(([t]) => `<a class="mado-chip mado-tag" href="${ctx.tagHref(t)}">#${ctx.esc(t)}</a>`).join('')}</nav>` : ''}
        ${rest.length ? `<h2 class="mado-bh">${ctx.T.bLatest}</h2>${grid(rest, ctx)}` : ''}`;
    }
  });
})();
