# Configuration reference

Settings are published to Nostr from the settings page (`admin.html`), signed with your npub (NIP-78, kind 30078). The page has three blocks: *Mado* (Articles, Site, Appearance, Interactions), *Nostr* (Account, Relays) and *General* (Updates, About). `config.json` has the same format and is optional: if both exist, what is published on Nostr wins. This page is for reference; missing fields use the defaults shown.

## `author`

| Field | Default | Description |
|---|---|---|
| `npub` | `""` | Author's npub (or hex key). If empty, it is looked up in `<meta name="mado-npub">` in `index.html` and in the domain NIP-05 `_`. |

## `relays`

List of `wss://` relays to read from. Default: `relay.damus.io`, `nos.lol`, `relay.primal.net`, `relay.snort.social`. Relays from your published relay list (NIP-65) are added. On a site served over https, `ws://` relays (without encryption) are skipped: browsers block them and would mark the page “Not secure”.

## `remoteConfig` (NIP-78)

| Field | Default | Description |
|---|---|---|
| `enabled` | `true` | Read the settings from the signed Nostr event (kind 30078). |
| `d` | `""` | Identifier (`d` tag). Empty = automatic, one per site: `mado:domain/folder/`. |

The site first finds the npub (`config.json`, `<meta>` or NIP-05), then looks for the settings on its relays. They are kept in the visitor's cache: the saved copy is used straight away and refreshed in the background once it is older than `advanced.cacheMinutes`, so the page never waits for the relays when it has been visited before.

## `content`

| Field | Default | Description |
|---|---|---|
| `kinds` | `[30023, 1]` | `30023` = articles (NIP-23), `1` = notes. |
| `includeTags` | `[]` | Only posts with these hashtags. Empty = all. Case-insensitive. |
| `tagMode` | `"any"` | `"any"` = at least one hashtag, `"all"` = every hashtag. |
| `excludeTags` | `[]` | Hide posts with these hashtags. |
| `hideReplies` | `true` | Hide notes that reply to other notes. |
| `pinned` | `[]` | Article identifiers (`d` tag) or event ids shown first on the home page. |
| `maxPosts` | `300` | Maximum posts to load. |

## `site`

| Field | Default | Description |
|---|---|---|
| `url` | `""` | Public URL of the site. Used for verification (signed when published via NIP-78). |
| `title`, `description` | `""` | Empty = profile name and bio. |
| `logo` | `""` | Header image. Empty = profile picture. |
| `fallbackAvatar` | `""` | Used if there is no picture or it fails. Empty = `assets/img/nostrich.png`. |
| `useProfile` | `true` | Use the Nostr profile for title, description and picture. |
| `layout` | `"bento"` | Layout (structure) id from `layouts/layouts.json`. |
| `theme` | `"aurora"` | Theme (colours) id from `themes/themes.json`. |
| `font` | `"theme"` | Typeface: `"theme"` uses the one the theme brings (its `font` in `themes.json`); otherwise a typography id from `fonts/fonts.json`. |
| `colorMode` | `"auto"` | `"auto"`, `"light"` or `"dark"`. |
| `modeToggle` | `true` | Light/dark button. |
| `lang` | `"auto"` | `es`, `ca`, `en`, `it`, `de` or `"auto"` (browser). The URL can override it with `?lang=`. |
| `langSwitch` | `false` | Language selector in the header. |
| `dateFormat` | `"long"` | `"long"`, `"short"` or `"relative"`. |
| `perPage` | `10` | Posts per page. |
| `order` | `"desc"` | `"desc"` newest first, `"asc"` oldest first. |
| `showTags`, `showReadingTime`, `showSearch` | `true` | Show hashtags, reading time, search box. |
| `excerptLength` | `220` | Characters of the excerpt when an article has no summary. |
| `footer` | `""` | Extra footer text. |

## `nav`

| Field | Default | Description |
|---|---|---|
| `showAbout` | `true` | "About" page with the profile bio. |
| `socialGraph` | `false` | Animated social graph on the "About" page: the author in the centre, the people they follow around them, mutuals closer and glowing, and the connections between them (from the mutuals' follow lists). Hover to highlight a node's neighbourhood, drag nodes or the background, zoom with the buttons or Ctrl/pinch; tap a node to open its profile. |
| `graphMax` | `100` | Maximum people shown in the graph (mutuals first). |
| `sections` | `[]` | Menu entries that show a hashtag: `{ "label": "Bitcoin", "tag": "bitcoin" }`. |
| `links` | `[]` | External links: `{ "label": "GitHub", "url": "https://…" }`. |

## `filters`

Tag filter for visitors. Everything is optional and off by default.

| Field | Default | Description |
|---|---|---|
| `tagBar` | `false` | Tag bar above the listings: clicking a tag shows only those posts. |
| `source` | `"auto"` | `"auto"` = the `content.includeTags` tags if there are several; otherwise the most used. `"custom"` = the ones in `tags`. |
| `tags` | `[]` | Your own tags for the bar (with `source: "custom"`), in that order. |
| `max` | `12` | Maximum tags in the bar. |
| `showCounts` | `true` | Number of posts next to each tag. |
| `multi` | `false` | Choose several tags at once (route `#/tag/a,b`). |
| `multiMode` | `"any"` | With several: `"any"` = posts with any of them, `"all"` = with all of them. |
| `tagSearch` | `false` | Tag search box inside the tag bar. Enter opens the first match. |

## `interactions`

What other people do with your posts on Nostr. Each option is independent; all are off by default. Data is read from the relays in `relays`, so numbers may differ slightly from other clients.

| Field | Default | Description |
|---|---|---|
| `reactions` | `false` | Reactions (kind 7): one per person; the emoji breakdown shows on hover. |
| `replies` | `false` | Number of comments (kind 1 notes and NIP-22 comments, kind 1111). |
| `replyList` | `false` | Comment text, threaded, at the end of each post, in a collapsible block (collapsed by default), with a link to reply on Nostr. |
| `zaps` | `false` | Zaps (kind 9735): total sats. |
| `quotes` | `false` | Quotes: notes that mention the post (`q` tag). |
| `reposts` | `false` | Reposts (kind 6 and 16), one per person. |
| `inList` | `false` | Also show counters on the home page and listings. If `false`, only inside the post. |

Counters are kept in the local cache (`advanced.cacheMinutes`). The "Compact" layout does not show them in the list.

### Interacting from the site

Visitors can also take part without leaving the blog, on each post's page. Nothing changes for anyone who does not sign in.

- **Sign in** with a browser extension (NIP-07), Amber (Android) or a bunker (NIP-46). Mado never asks for the nsec; the session is remembered only in that browser.
- **React** (♥, kind 7) when `reactions` is on.
- **Comment and reply** to comments when `replyList` is on: notes get NIP-10 replies (kind 1), articles get NIP-22 comments (kind 1111).
- **Zap** when `zaps` is on, to the author's Lightning address (`lud16` or `lud06` in the profile): with WebLN if the browser has it (e.g. Alby), otherwise a Lightning invoice with a QR code, a copy button and a link to open the wallet. The zap shows up once the receipt reaches the relays. No sign-in needed: without a session the zap is sent anonymously (NIP-57 `anon`, signed with a one-time key); signing in from the zap dialog sends it with the visitor's name. If the author's wallet does not support Nostr zaps, the visitor is told and can still pay as a normal Lightning payment (it reaches the author but does not show on Nostr).

Events are published to the site's relays, the author's and the visitor's own (their NIP-65 list). The sign-in code (`assets/js/visitor.js` and `assets/js/vendor/nostr-signer.js`) only loads when someone uses it.

## `advanced`

| Field | Default | Description |
|---|---|---|
| `cacheMinutes` | `10` | How long the saved copy counts as up to date. Older than this, it is still shown at once and refreshed from the relays in the background. `0` = always refresh. |
| `cacheDays` | `7` | How long posts, profiles, counters and settings are kept in the visitor's browser (the site shows them instantly, then updates). After that they are discarded. `0` = keep nothing. Nothing about the visitor is stored. The settings page (*Nostr → Relays → Clear this browser's cache*) empties it in that browser. While it is above `0`, the footer says so in one line in the site's language. |
| `timeoutMs` | `7000` | How long to wait for relays. |
| `verifySignatures` | `true` | Discard events whose signature does not match. Keep it on. |

## `feed`

| Key | Default | What it does |
|---|---|---|
| `enabled` | `true` | RSS feed of your articles (`feed.xml`, NIP-23 only, no notes) for news readers outside Nostr. The site then adds `<link rel="alternate">` and a small RSS link in the footer. In the settings page: *Mado → Site → Outside Nostr*. |
| `items` | `20` | How many articles the feed lists. |

### RSS feed and share pages

A static site can't build files by itself, so `tools/static.mjs` (Node 22, no dependencies) does it:

- `feed.xml`: the RSS feed (title, link, summary, date, tags and image of each article).
- `p/<slug>/index.html`: one small page per article with its title, image and summary (Open Graph and Twitter Card), so a shared link shows the article's card in social networks and messaging apps. It opens the article in the blog straight away. **Copy link** on an article uses this address when it exists.
- `p/index.json`: which articles have a page and whether there is a feed (the site reads it).

An article's page is removed when the article is deleted (NIP-09) or filtered out. If it just didn't arrive (a relay that doesn't answer), the page is kept and only removed after three runs in a row without it.

It reads the settings just like the site (`config.json`, the npub meta tag, NIP-05 and the settings signed on Nostr) and checks every signature.

- **Fork on GitHub:** the *Static files* workflow (`.github/workflows/static.yml`) runs it every 3 hours and commits the result; GitHub Pages publishes it. Enable Actions in your fork once (Actions tab) and, with a custom domain, set the repository variable `MADO_URL` to your public URL. Run it by hand with *Run workflow*.
- **Zip on another host:** `node tools/static.mjs --dir . --url https://your-site/` from the site folder, by hand or from cron, then upload `feed.xml` and `p/`.

## Site routes

| Route | Page |
|---|---|
| `#/` · `#/page/2` | Home |
| `#/post/<id>` | Article (by `d` tag) or note (by id) |
| `#/tag/<hashtag>` · `#/tag/a,b` | Posts with a hashtag |
| `#/search/<text>` | Search |
| `#/about` | About |

Add `?lang=xx` before the `#` to force a language, e.g. `…/mado/?lang=en#/about`.

## Not in the settings

- **New version notice** (*General → Updates*, only in your own copy): off by default. It is kept in each browser, not in the settings. When on, the settings page asks GitHub (`api.github.com/repos/oluengo/mado/releases/latest`) once a day when you open it; *Check now* asks at once. It sends no data about you, and visitors of the site never connect to GitHub. On oluengo.github.io it is not shown.
- `app` (the old «Enter Nostr» viewer, removed in 0.12.0) is ignored if an older `config.json` still has it.

