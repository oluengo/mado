# Getting started

## What you need

- A Nostr account (your **npub**). You publish with your usual client (Habla, Yakihonne, Primal, Damus…); Mado only reads and shows.
- A GitHub account — or any static host (see [Self-hosting](self-hosting.md)).

## 1. Get the files

**Fork** this repository. If you want the site at `https://YOUR-USER.github.io/` instead of `/mado/`, see [Self-hosting](self-hosting.md#on-your-main-github-pages-site).

Not using GitHub? Download `mado-<version>.zip` from the [latest release](https://github.com/oluengo/mado/releases/latest) and upload the contents of its `mado/` folder to your host; then go to step 3.

## 2. Turn on GitHub Pages

*Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)` → Save.*

After a minute your site is at `https://YOUR-USER.github.io/mado/`. Without settings it shows a setup screen where you can try any npub.

## 3. Tell the site who you are

The site needs your npub to find your settings. Any of these three:

- **Domain NIP-05** (nothing to edit): if `https://YOUR-DOMAIN/.well-known/nostr.json` has the name `_` with your key, Mado uses it. See [Verification](verification.md).
- **`index.html`**: uncomment `<meta name="mado-npub" content="npub1…">` and put your npub.
- **`config.json`**: write your npub in `author.npub`.

## 4. Configure and publish to Nostr

Open `https://YOUR-USER.github.io/mado/admin/`. **Mado never asks for your nsec**: you sign in with a signer.

1. **Sign in** with your browser extension (NIP-07: Alby, nos2x…), with **Amber** (on Android) or with a **bunker** (NIP-46: paste your `bunker://` link, e.g. from nsec.app or Amber). The session is remembered in that browser and your settings load automatically.
2. Go through the blocks on the left: *Mado* (Site, Appearance, Interactions), *Nostr* (Account, Relays) and *General* (Updates, About). **Preview** opens the site with your changes, only in your browser. The top bar shows "Unsaved changes".
3. Click **Save** (or Ctrl+S): the settings are signed (NIP-78, kind 30078) and published to your relays. The site reads them from there; nothing to upload to the repository.

**Try without an account** lets you change everything and preview it, but not save.

Each site has its own settings, identified by its domain and folder (`mado:user.github.io/mado/`), so you can run several with the same npub. It is a public event (your visitors read it): any app that shows Nostr app data (kind 30078) will see it.

In *General → About → Backup*, **Export backup (JSON)** downloads the settings: a backup, or a `config.json` if you prefer not to depend on relays. If both exist, the one published on Nostr wins.

### Articles (author panel)

Signed in as the site's author, the settings page shows **Articles** at the top of the *Mado* block (visitors and other accounts never see it):

- **Articles:** your published articles and drafts, with reactions, comments and zaps for each one. **Edit**, **View** or **Delete** (asks first; relays are asked to remove it with a NIP-09 deletion, though some relays or apps may keep showing it). An article with a newer draft also has **Delete draft**.
- **Write:** a visual editor. You write as it will look and it is saved as Markdown (NIP-23), so any Nostr app can read it.
  - Select text for the formatting bar (bold, italic, link, heading, quote, code); Ctrl+B, Ctrl+I and Ctrl+K also work.
  - Type **/** at the start of a line for headings, quotes, lists, images, code, dividers or Nostr notes. `## `, `### `, `> `, `- `, `1. `, `---` and ```` ``` ```` at the start of a line turn into that block.
  - **Enter** starts a new paragraph; **Shift+Enter** is a line break inside it. Pasted text with several lines is read as Markdown.
  - **Focus mode** leaves only the text. What you write is kept in the browser as you type (automatic draft) until you save it.
  - **Details:** identifier (the article address), tags and image, with the card shown when the article is shared. **Preview** draws it with your blog's own layout, theme and typeface.
  - **Save draft** (kind 30024, not shown on the blog) or **Publish** (kind 30023); publishing also deletes that article's draft (your signer may ask a second time).
- **Note:** publish a short note (kind 1); `#hashtags` become tags.
- **Activity:** comments on your posts, mentions and zaps, with **Reply** right there.
- **Statistics:** reactions, comments and zaps per article, with totals.

It is not a full Nostr client: only what concerns your own site.

## 5. Verify your site (recommended)

So visitors know the site really is yours — see [Site verification](verification.md). It takes two minutes.

## Updating

Your settings and your posts live on Nostr, so updating Mado is just syncing your fork (*Sync fork* on GitHub) or uploading the files of the new zip. *General → Updates* can tell you when there is a new version. Keep your `index.html` or `config.json` if GitHub asks about conflicts.
