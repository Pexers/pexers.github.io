# Notes for AI agents

A static Jekyll 4 site styled like a UNIX home directory. No theme gem, no framework, no web fonts, no icon CDN. Everything that renders is in this repo. One script (`assets/js/main.js`) adds extras; every page still works without it.

**Never commit, stage or push.** Leave all changes in the working tree; the owner reviews and commits them.

## Run and check

- `docker compose up`, then http://localhost:4000/me/. It rebuilds on save, and build errors appear in the compose output. Changes to `_config.yml` or `_plugins/` need `docker compose restart`.
- Tests: `docker compose run --rm test`. It starts the site if needed; CI runs the same command. One file or test: `docker compose run --rm test npx playwright test terminal.spec.js -g games`. Failure screenshots land in `tests/test-results/`.
- Production build, same as CI: `docker compose run --rm site sh -c "bundle install --quiet && JEKYLL_ENV=production bundle exec jekyll build -d /tmp/out/me && cp -r _root/. /tmp/out/ && cp /tmp/out/me/404.html /tmp/out/"`
- Check visual changes in the browser at desktop width and at mobile width (768px or less).

## Tests

Playwright, a few tests per core feature: `site.spec.js` (pages, 404, sidebar, mobile drawer) and `terminal.spec.js` (commands, games, vim). Any JavaScript error fails a test (`fixtures.js`). Pages come from `/fs.json` and games from `ls ~/.games`, so new ones are covered without editing a test.

- Test core behavior through what a visitor sees. No tests for game rules, exact styles or copy, or past bugs.
- When a feature changes, change its test. When it goes away, delete the test.
- The Playwright image tag in `compose.yaml` must match `@playwright/test` in `tests/package.json`. To update: change both, then `docker compose run --rm --no-deps test npm install --package-lock-only`.

## The site is a home directory

File names are URLs and sidebar entries. Menus are named only by their file name (heading, tab and SEO show `~/name`); guides have a `title`.

The site lives under `/me/` (`baseurl` in `_config.yml`) so other repos can publish at `pexers.github.io/<repo>/`. The root `pexers.github.io/` only redirects to `/me/` (`_root/index.html`). Permalinks leave out `/me`; `relative_url` adds it.

| File | Sidebar | URL |
| --- | --- | --- |
| `_menus/whoami.md` | `whoami` (file) | `/me/whoami/` |
| `_menus/diy.md` | `diy/` (folder) | `/me/` (set by `permalink: /`) |
| `_diy/2024-09-21-some-guide.md` | `diy/some-guide.md` | `/me/diy/some-guide/` |

A menu named like a collection (`diy.md` and `_diy/`) is a folder: its page lists the collection newest first. To add a folder, add a collection to `_config.yml`, a `_<name>/` directory and a `_menus/<name>.md`.

## Map

| Path | Purpose |
| --- | --- |
| `_config.yml` | Site settings, collections and their URLs, kramdown and Sass options |
| `_layouts/default.html` | The only layout: top bar, sidebar, page header, content, footer and the terminal `<dialog>` |
| `_includes/listing.html` | A folder's file listing |
| `_plugins/` | `markdown.rb`: `> [!NOTE]` alerts, lazy images, and external links open in a new tab. `menus.rb`: menu titles as paths (`~/whoami`) |
| `_menus/*.md`, `_diy/*.md`, `404.md` | Content |
| `fs.json` | The `~/` tree for the terminal, built from the same menus and collections as the sidebar |
| `assets/js/main.js` | The only script: sidebar resize/hide and the `pexsh` terminal |
| `_sass/_tokens.scss` | Colors, fonts, sizes and the `$mobile` breakpoint. Restyle the site here |
| `_sass/*.scss` | One partial per area (base, icons, layout, components, alert, syntax, terminal), `@use`d by `assets/css/style.scss` |
| `.github/workflows/deploy.yml` | On push to `main`: build into `_site/me/` plus the root files, test, deploy to Pages (Settings > Pages > Source must be "GitHub Actions") |
| `_root/` | Files published at the site root, outside `/me/`: the redirect to `/me/` |
| `tests/` | Playwright tests (`baseURL` ends in `/me/`, so use relative paths like `page.goto('./')`) |

## Writing content

Pages are plain Markdown. `layout: default` is applied automatically. The page header (path, date, title, description) comes from front matter, so the body starts with text, not a heading.

Guide: `_diy/YYYY-MM-DD-slug.md`. The file name sets the date and the URL.

````markdown
---
title: Short title
description: One sentence, shown under the title, in the listing and in SEO tags.
image: /assets/img/slug/thumb.jpg   # listing thumbnail, optional
---

# Introduction

Text...

# Step-by-Step Guide

## Step 1: Do the first thing

1. Do this.
2. Then this:

    ![]({{ '/assets/img/slug/step1.webp' | relative_url }}){: width="300"}

> [!TIP]
> Alerts use GitHub syntax: NOTE, TIP, WARNING or CAUTION.
````

- Headings: `#` for sections, `##` for steps, `###` for sub-sections. They render one level down (`#` is an `<h2>`; the title is the only `<h1>`).
- Images: `![](url){: width="N"}`. A paragraph of only images is centered, so consecutive image lines sit side by side. Inside a list item, leave a blank line and indent the image by 4 spaces.
- Image files live in `assets/img/<slug>/` and are the page's main weight, so shrink them: WebP at most 2× the displayed width, and the `image:` thumbnail as a JPEG of at most 480px (social previews need JPEG). For example: `docker run --rm -v "$PWD:/w" -w /w alpine:3 sh -c "apk add -q imagemagick imagemagick-webp imagemagick-jpeg && magick photo.jpg -auto-orient -resize '600x>' -strip -quality 80 assets/img/slug/step1.webp"`. Convert animated GIFs with `gif2webp -lossy` (package `libwebp-tools`). Leave videos on GitHub's CDN.
- Video: `<figure><video src="..." width="480" controls preload="metadata"></video><figcaption>...</figcaption></figure>`.

Menu: `_menus/name.md`, no `title` needed.

```markdown
---
description: ...     # optional, shown under the heading
order: 2             # position in the sidebar
permalink: /         # optional, only for the home page
---
```

## Interactive extras (`assets/js/main.js`)

- **Sidebar and terminal state:** sidebar width and hidden state, and the terminal's position and size, are saved in `localStorage`. An inline script in `<head>` restores the sidebar before the first paint. An open terminal stays open across pages (`sessionStorage`).
- **Terminal files:** from `/fs.json`, plus `HIDDEN` for files that exist only in the terminal (`.bashrc`, `~/.games`).
- **To add a command:** add a function to `commands`. It gets the arguments as an array and writes with `print(...)`. List it in `help`, unless it's an easter egg like `vim`, `sudo` or `rm`.
- **Full-screen programs** (vim, games): `takeOver(view, { stop, escape?, command? })` hides the shell and shows `view`; `giveBack(view, ...lines)` restores it. On touch screens they fill the whole screen, and game boards shrink to fit. Ctrl+C calls `escape` or `stop`, and `command` receives lines typed in the input.
- **To add a game:** write a function that returns `{ name, score, help, input(action), tick(), render() }` and add it to `.games` in `HIDDEN`. `tick()` returns the milliseconds until the next tick, `render()` returns text where `{...}` is highlighted, and `over` marks a loss. Keep games hidden: never link them from pages or the sidebar.
- **Text art:** `span()` and `paint()` put box-drawing and block characters (`─│┌█`) in one-column `.cell`s, because Android's monospace font lacks them and the fallback font is wider. Use those helpers for art; other non-ASCII characters are not fixed.

## Design

- Dark and monochrome. Mono font for headings and UI chrome (sidebar, paths, dates), sans for reading.
- Yellow (`--accent`) only for links, the focus ring, the cursor, the left edge of the current sidebar row and executables in the terminal. Everything else is grey.
- Square corners (`--radius: 4px`). Selection is a subtle grey row with a thin yellow left edge, never a solid block.

## Rules

- Colors, fonts and sizes are CSS variables in `_sass/_tokens.scss`. Reuse them; don't hard-code values.
- Keep CSS lean: style only what the content uses, and delete rules when their markup goes away.
- Icons are Octicons in the `$icons` map in `_sass/_icons.scss`; to add one, paste its `d` path. Use them as `<i class="icon icon-<name>" aria-hidden="true"></i>`.
- Interactive elements keep a 44px minimum target (`--tap`) and the global `:focus-visible` ring. Exceptions: desktop sidebar rows (32px) and the resizer. Motion respects `prefers-reduced-motion`.
- The mobile drawer is a native `popover` (no script): keep `<aside popover id="sidebar">` opened by the top bar button's `popovertarget`.
- `$mobile` in `_tokens.scss` must match the `matchMedia` query at the top of `main.js`.
- `main.js` is plain browser JavaScript with no build step and no dependencies. Keep it that way.
- `assets/css/style.scss` is processed by Liquid, so never put `{% %}` or `{{ }}` in it, not even in comments.
- Link to internal pages and assets with `{{ '/path' | relative_url }}`.
- The `ruby:4.0` image in `compose.yaml` must match `ruby-version` in `deploy.yml`.
- Gems are pinned in `Gemfile.lock`. To update them: `docker compose run --rm site bundle update`.