# Changelog

## Unreleased

- **New look.** Four new themes with soft animated backgrounds: **Aurora** (dark, moving aurora lights; the new default), **Brisa** (light, pastel, cards), **Voltio** (black, lime and a grid, uppercase headings) and the classic **Tinta** (paper, ink and editorial red). Each has a light and a dark version; the animation stops for visitors who ask for reduced motion. Older themes look as before.
- **Bento layout** (the new default): floating top bar; on the home page, the featured article large, a profile card with *Follow on Nostr* and the latest notes (or topics), then topics and cards with covers (a gradient cover if an article has none). Wide screens are used in full; on phones everything stacks.
- **Reading:** every article gets a reading progress bar; in Bento, wide screens also show a table of contents that follows the reading.
- New typeface **Grotesk** (Space Grotesk headings, Inter text), the new default.
- The Nostr viewer is now **«Enter Nostr»**, a **beta only for the site owner** (`app.access: "all"` is no longer offered). Clean, centred design: a top bar with the sections in the middle (on phones they move to a bar at the bottom), a single column with notes separated by thin lines, four evenly spaced actions, a box to post without leaving the feed, line icons and threads in a panel that slides over the feed (the feed keeps its place when you close it). Signed in as the owner, the blog's top bar shows *Enter Nostr*.
- **Article editor** redesigned: full screen with a minimal bar (state, words and reading time, *Write / Preview*, *Save draft*, *Publish*), cover, large title and summary, a formatting toolbar (with Ctrl+B / Ctrl+I / Ctrl+K) and a **/** menu at the start of a line to insert headings, quotes, lists, images, code, dividers or Nostr notes. Identifier, tags and image go in the *Details* panel, with a preview of the card shown when the article is shared.

## 0.11.0 (2026-11-29)

- **Nostr viewer** at `app/`: a Nostr client with your site's design (theme, mode and typeface). Home (following and global), hashtags, threads, profiles, notifications, posting, replies, reactions, reposts and quotes, zaps (WebLN or QR) and private messages (NIP-17, decrypted only in memory). Same session as the settings page and the blog; own notes link to the author panel.
- Only for the site owner by default; `app.access: "all"` (*Advanced → Nostr viewer*) opens it to anyone who signs in. The settings page links to it, and so does the blog footer for a signed-in account that may use it.
- The signer gains NIP-44 encryption (extension or bunker) for private messages.
- A copy with no owner (no npub), such as the template at oluengo.github.io/mado/app/, says so and links to how to install your own copy (fork or zip).

## 0.10.0 (2026-11-28)

- **RSS feed:** `feed.xml` with your latest articles (NIP-23 only) for news readers outside Nostr. The site links it with `<link rel="alternate">` and a small RSS link in the footer. On by default; `feed.enabled` (*Advanced → Outside Nostr*) turns it off.
- **Share cards:** a small page per article (`p/<slug>/`) with its title, image and summary (Open Graph and Twitter Card), so a shared link shows the article's card; it opens the article in the blog. **Copy link** uses it.
- Both are built by `tools/static.mjs` (Node 22, no dependencies, signatures checked). In a fork, the new *Static files* workflow runs it every 3 hours and commits the result; on another host, run it by hand or from cron. It's also in the zip.

## 0.9.0 (2026-11-28)

- **Your own copy:** each release gets `mado-<version>.zip` with just what a site needs (website, settings page, themes, layouts, typefaces, assets, an empty `config.json`, licence and credits; no docs or examples). Upload it to any static host. `node tools/package.mjs` builds it, and the new `release.yml` workflow attaches it to each GitHub release.
- The copy published at oluengo.github.io/mado/ now only runs on oluengo.github.io (its author's blog). A website elsewhere that loads Mado from there shows a notice, in the browser's language, with a link to download its own copy. Forks and zips have no such check.
- Lightweight instances that load Mado from another site are no longer documented, and `examples/instance/` is gone. Install with a fork or the zip.

## 0.8.1 (2026-11-28)

- Zaps without signing in: visitors can send an anonymous zap (NIP-57 `anon`, signed with a one-time key that is never stored), or sign in from the zap dialog to send it with their name.
- If the author's wallet does not support Nostr zaps, the zap dialog says so and offers a normal Lightning payment instead (with the comment if the wallet accepts one; confirmed automatically when the wallet supports LUD-21 `verify`).
- Author panel: **Delete** articles and drafts (NIP-09 deletion, with confirmation). Publishing an article also deletes its draft.
- Deletions follow NIP-09 more closely: deleting an article address only hides the versions published before the deletion, so republishing with the same identifier shows it again; only the author's own deletions count.
- The footer says in one line that the site keeps a copy in the browser to load faster (only while `advanced.cacheDays` is above 0).

## 0.8.0 (2026-11-27)

- Author panel in the settings page (only for the site's author): write and edit articles (NIP-23) in Markdown with a live preview drawn by the blog itself, drafts (kind 30024), notes, an activity list with comments, mentions and zaps (reply in place) and statistics per article. Works with extension, Amber and bunker; text being written is kept in the browser until saved.
- Interact from the site: visitors who sign in with an extension (NIP-07), Amber or a bunker can react, comment and reply to comments on each post, and send zaps (WebLN if available, otherwise a Lightning invoice with QR; confirmed when the receipt arrives). Each action follows its `interactions` option; without signing in nothing changes. Comments on notes are NIP-10 replies, on articles NIP-22 comments. The code loads only when used.
- Faster loading: posts, profiles (also of commenters), counters, verification and the site settings are kept in the browser and shown at once, then refreshed from the relays in the background. The settings no longer block the first paint when the saved copy is old. Saved data expires after `advanced.cacheDays` (default 7; `0` = keep nothing) and is trimmed automatically if the browser runs out of space. *Clear this browser's cache* in the settings page empties all of it.

## 0.7.1 (2026-11-16)

- Livelier social graph: connections between the people you follow (from your mutuals' follow lists) form groups; entrance animation from the centre; nodes keep drifting gently; mutuals glow and small pulses travel along their lines.
- Hovering a node lights up its neighbourhood and dims the rest; drag nodes, drag the background to pan, zoom with the buttons or Ctrl/pinch (the plain wheel still scrolls the page).
- It only animates while visible and follows theme and light/dark changes; with "reduce motion" it is drawn still.

## 0.7.0 (2026-11-16)

- Optional social graph on the "About" page (`nav.socialGraph`, off by default): an animated network with the author in the centre, the people they follow around them and mutual follows closer and highlighted. Nodes can be dragged; tapping one opens the profile on njump.me. `nav.graphMax` limits the nodes (mutuals first).
- The graph code (`assets/js/graph.js`) only loads when the option is on.
- Language selectors (site header and settings page) show only the code (ES, CA, EN, IT, DE); the full name is the tooltip.

## 0.6.0 (2026-11-09)

- Settings page with sign-in: browser extension (NIP-07), Amber on Android (NIP-55) or a bunker (NIP-46, e.g. nsec.app or Amber). Mado never asks for the nsec; the session is remembered in that browser.
- After signing in, the site's settings load from Nostr; **Save** (or Ctrl+S) signs and publishes them, with an "Unsaved changes / Saved" indicator. "Try without an account" allows changing and previewing without saving.
- Each site can have its own settings page at `/folder/admin/` (one `index.html` that loads the settings page from Mado): e.g. `/blog/admin/`. Also `/mado/admin/`.
- The settings page refuses to save a site that belongs to another npub.
- Export, import and JSON moved to *Advanced → Backup*.

## 0.5.0 (2026-11-06)

- Settings live on Nostr: the settings page signs them with a NIP-07 extension (**Connect with extension**, **Publish to Nostr**) and the site reads them from the relays (NIP-78, kind 30078). No need to upload `config.json`.
- One settings event per site, identified automatically by domain and folder (`d` = `mado:host/path/`); the old shared `mado-config` identifier is still read.
- The site finds its npub in `config.json`, in `<meta name="mado-npub">` in `index.html`, or in the domain NIP-05 (`_`). Relays from the author's NIP-65 list are added.
- `config.json` is optional (backup or an alternative without Nostr); if both exist, Nostr wins. Lightweight instances need only `index.html`.
- Settings page: publish, preview, discard and export in the top bar; loads the published settings on open.
- Config format version 2: old files are migrated (remote settings enabled).

## 0.4.0 (2026-10-30)

- Optional tag filter for visitors (`filters` in config.json, off by default): tag bar above the listings (automatic from `includeTags` / most used, or your own list), single or multiple choice (any/all), post counts, and a tag search box in the bar.
- The separate tags page (`#/tags`, `nav.showAllTags`) is removed: the tag bar and its search replace it. Old `#/tags` links go to the home page.
- Route `#/tag/a,b` shows posts with several tags.

## 0.3.0 (2026-10-28)

- Interactions, each one optional and off by default (`interactions` in config.json): reactions, comments (count and threaded text), zaps (sats), quotes and reposts. Counters on the home page/listings can be turned off with `inList`.
- Comments include NIP-22 (kind 1111); threaded replies in a collapsible block (collapsed by default) with author name and picture, plus a "Reply on Nostr" link.
- Settings page reorganised into tabs (Author, Content, Appearance, Site, Interactions, Menu, Verification, Advanced) to avoid long scrolling; the active tab is remembered. Shows the Mado version.
- Layout API: `ctx.ix(post)` adds the counters to custom layouts.

## 0.2.0 (2026-10-28)

- Version number shown next to "Made with Mado" (links to the releases).

- Videos in notes and articles show as players, paused until the visitor starts them (by file extension or NIP-92 `imeta` type).
- YouTube links (watch, youtu.be, shorts, live) show the thumbnail with a play button; the player (youtube-nocookie) only loads when the visitor clicks, keeping the start time.

## 0.1.0 — beta (2026-10-24)

- First public beta.
- Articles (NIP-23) and notes, hashtag filters, pinned posts, search, tags, About page.
- Layouts: list, grid, sidebar, featured, timeline, compact (extensible: `layouts/`).
- Colour themes: Violet, Ocean, Forest, Sand, Graphite, Sakura (light/dark).
- Typographies: mono, serif, sans.
- Old theme ids (minimal, revista, tarjetas) are migrated automatically.
- Signature verification of every event (NIP-01).
- Site verification via NIP-05 or signed link (profile website / NIP-78), shown as a halo on the avatar.
- Settings page with export/import and optional NIP-78 publishing.
- Languages: es, ca, en, it, de (blog and settings page, `?lang=` parameter).
- Lightweight instances: run a blog from another folder with only `index.html` + `config.json` (`examples/instance/`, `admin.html?site=`).
