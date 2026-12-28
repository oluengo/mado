# Changelog

## 0.14.1 (2026-12-28)

- **Settings page of oluengo.github.io/mado:** “Preview” (and the editor's preview and “View” links) showed the project website instead of a blog. The blog template is now published there as `blog.html`, so the preview shows the blog with the settings of the account you signed in with. Your own copies are not affected; `data-page` on the settings page script can point to a blog page other than `index.html`.
- Project website: the line above the title reads “mado · window” (without the kanji).

## 0.14.0 (2026-12-28)

- **Mentions with names:** `nostr:npub…`, `nostr:nprofile…`, and `npub…`/`nprofile…` on their own or after `@`, now show as “@Name” linking to the profile on njump.me, in articles, notes, comments and “About”. While the name arrives, or if the profile has none, the short npub. All missing names are asked for in one query and cached with the commenters' profiles. Summaries (on the site, in RSS and in share pages) carry the name too. Code, addresses and `[text](nostr:…)` links are left alone; `note`, `nevent` and `naddr` stay as short links.
- **Summaries:** removing addresses no longer leaves stray quotes, brackets or `< >`, and `#hashtags` keep their `#`.
- **Bento:** with the “Notes” block on, “Latest articles” shows only articles (notes were repeated).
- **Tags:** in notes, a tag already in the text as `#hashtag` is not repeated as a chip.
- **Contrast:** primary buttons in the dark settings page (and the editor's “Write” and “Publish”) use dark text; the cache notice and the version in the footer are easier to read in every theme (Cobalt light: slightly lighter muted text).
- **Theme button:** moon in light mode, sun in dark mode, on the site and in the settings page.
- **Editor on phones:** the top bar fits on one line (icons for Write/Preview, short “Publish”).
- **Relays warning:** an unencrypted `ws://` relay is reported only where the browser really blocks it; on an `http://` page it says it works there but not on an https site, and `ws://localhost` gives no warning.
- Texts: the NIP-05 help no longer mentions an “Author” tab; Spanish and Catalan always say “relés”.
- Landing screenshots with English content.

## 0.13.0 (2026-12-28)

- **Libraries up to date and in the repository:** marked 18.4.4 and DOMPurify 3.5.2 (before: 12.0.2 and 3.1.6, loaded from cdnjs). The site and the settings page no longer load code from other servers.
- **Content Security Policy** on the site and the settings page: only their own code runs. Relays, images, videos, Google Fonts and YouTube still work. See `docs/self-hosting.md` if you add scripts from elsewhere.
- **Links:** `[text](nostr:…)` in an article now opens the profile or note on njump.me with its own text, and `nostr:` inside code is left alone. In notes, an address in quotes or between `< >` is no longer turned into a broken link.
- **Search:** page 2 of the results searches the same words (it searched “words/page/2”). An address with a stray `%` no longer leaves the blog blank.
- **Zaps:** only receipts signed by the author's Lightning server (its `nostrPubkey`, NIP-57) are counted, so fake receipts are left out.
- **Relays:** with several relays, each one is paged on its own, so articles are no longer skipped when there are more than 200 events. Local `ws://localhost` relays work on https pages.
- **Share pages (`tools/static.mjs`):** an article's page is kept if the article just didn't arrive; it is removed when the article is deleted or after three runs in a row without it.
- Leftovers of the old viewer removed (encryption in the signer and unused texts).
- Automated tests in `tests/` run on every push and before «Publicar».

## 0.12.3 (2026-12-28)

- **Editor: nothing is lost when opening and saving.** Links to Nostr (`[text](nostr:…)`) were turned into plain text, and links and images lost their title. Both are now kept. The editor also warns about anything else that would not survive opening and saving (for example HTML, footnotes or checkboxes), not only HTML and footnotes.
- Tests for the editor in `tests/` (`npm install && npm test`).

## 0.12.2 (2026-12-26)

- **Relays without encryption (`ws://`)** are skipped on websites served over https: browsers block them anyway and mark the page “Not secure”. The settings page warns when the relay list has one (use `wss://`). On a local `http://` copy they still work.

## 0.12.1 (2026-12-26)

- **Bunker that does not answer:** signing in or signing with a bunker (NIP-46, e.g. Amber as a bunker) no longer waits forever on “Signing…”. If the signer does not answer within 45 seconds (3 minutes when it asks you to approve on its website), Mado stops and says so, suggesting to check the relays of the connection in the signer or to sign in again. In the settings page, the author panel and for visitors.

## 0.12.0 (2026-12-25)

**Redesign.** Nothing is removed: the earlier layouts and themes are all still there.

- **Six new layouts:** **Magazine** (the latest article large with its cover, then text columns without images), **Index** (grouped by year, titles only, date in the margin), **Split** (the author card fixed on one side, in colour; articles with thumbnails on the other), **Mosaic** (cards of different heights), **Full screen** (one article per screen, full-bleed cover) and **By topic** (one scrollable row per tag). Plus **Bento** (floating top bar, featured article, profile card with *Follow on Nostr*, latest notes and cards with covers), now the default.
- **Ten new themes**, each in light and dark: **Aurora**, **Brisa**, **Voltio** and **Tinta** (soft animated backgrounds that stop for visitors who ask for reduced motion), and **Coral**, **Limón**, **Noche**, **Cobalto**, **Laguna** and **Caramelo**.
- **Typefaces:** each theme brings its own; the new default *The theme’s own* uses it (or choose a fixed one). New: **Grotesk**, **Elegant**, **Black** and **System**.
- **Reading:** a reading progress bar on every article; in Bento, wide screens also show a table of contents that follows the reading.
- **Line breaks are respected:** a single line break in an article is shown as a line break, also in articles written with other Nostr apps.
- **Visual editor:** you write as it will look, and it is saved as Markdown. A toolbar appears when you select text; **/** at the start of a line inserts headings, quotes, lists, images, code, dividers or Nostr notes; typing `## `, `> `, `- `, `1. ` or `---` at the start of a line turns it into that block. Enter starts a new paragraph and Shift+Enter a line break. Focus mode, automatic draft in the browser, and a *Details* panel (identifier, tags, image) with the card shown when the article is shared. Pasted text with several lines is read as Markdown.
- **Settings page reorganised** in three blocks: **Mado** (Articles, Site, Appearance, Interactions), **Nostr** (Account, Relays) and **General** (Updates, About). In *Appearance*, layouts and themes are shown as thumbnails; tap one to choose it.
- **New version notice** (only in your own copy, fork or zip): off by default. When on, the settings page checks GitHub (api.github.com) once a day when you open it, sending no data about you; *Check now* does it at once. With a new version, a strip links to how to update (fork: *Sync fork*; zip: replace the files, your `config.json` is kept).
- **«Enter Nostr» (the `app/` viewer) is removed.** Its old addresses lead to the home page. Replying to comments, mentions and zaps stays in the author panel (*Articles → Activity*). The `app` setting is ignored.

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
