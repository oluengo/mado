# Self-hosting

Mado is plain static files with relative paths, so it runs on any static host and in any folder.

## Your own copy

Every Mado site runs its own copy of the code: a fork on GitHub or the files of the zip. The copy published at `oluengo.github.io/mado/` only runs its author's blog; if another website loads it from there, it shows a notice instead of the blog.

- **Fork:** see the README. GitHub Pages publishes it and **Sync fork** updates it.
- **Zip:** each [release](https://github.com/oluengo/mado/releases) has `mado-<version>.zip` with just what the site needs (no docs or examples). Unzip it and upload the contents of `mado/` to your host. To update, replace the files with those of the new zip; your settings live on Nostr, so they stay. To build the zip yourself from the repository: `node tools/package.mjs` (Node 18 or newer), which writes `dist/mado-<version>.zip`.

## On your main GitHub Pages site

To serve Mado at `https://user.github.io/` (or inside it, e.g. `/blog/`):

- **Whole site:** copy the contents of this repo into your `user.github.io` repository.
- **Subfolder:** copy everything into a folder, e.g. `blog/`. The site will be at `https://user.github.io/blog/`.

Keep `.nojekyll` at the root of that repository if you use NIP-05 verification.

## Your own domain on GitHub Pages

*Settings → Pages → Custom domain*, then point your DNS as GitHub explains. NIP-05 then works with `name@your-domain`.

## Any other static host

Netlify, Cloudflare Pages, Vercel, a VPS with nginx or Apache, shared hosting… Upload the files and you are done. No build command, no server-side code.

### Serving `nostr.json` (NIP-05)

The file must be reachable at `https://your-domain/.well-known/nostr.json`. Most hosts serve it as-is. If your server hides dot-folders, allow it — for example in nginx:

```nginx
location /.well-known/nostr.json {
  add_header Access-Control-Allow-Origin *;
  default_type application/json;
}
```

Nostr clients read this file from other origins, so it needs `Access-Control-Allow-Origin: *` (GitHub Pages already sends it).

## Checklist

- Your npub in `index.html` (`<meta name="mado-npub">`), in `config.json` or in the domain NIP-05 `_`.
- `assets/`, `layouts/`, `themes/` and `fonts/` next to them.
- HTTPS (needed for verification and for most relays).
- Optional: remove `admin.html`, `admin/` and `assets/js/admin*.js` from production once configured.

## Security policy (CSP)

`index.html`, `admin.html` and `admin/index.html` carry a Content Security Policy in a `<meta>` tag: only the site's own scripts run, and relays (`wss:`), HTTPS requests (NIP-05, Lightning), images, videos, Google Fonts and YouTube (`youtube-nocookie.com`) are allowed. If you add your own scripts or styles from another server, add their host to that tag. If you make your own page that loads Mado (like a blog in another folder), copy the same tag and load `assets/js/vendor/marked.min.js` and `assets/js/vendor/purify.min.js` from your copy; the settings page goes in `admin/index.html` as `<script src="…/assets/js/admin-loader.js" data-site="../"></script>`.

## Embedding in an existing website

Mado takes over the page it runs in, so the simplest way is its own folder (`/blog/`) linked from your menu. If you want it inside another page, use an `<iframe src="/blog/">`.
