# Notes for AI agents

A static Jekyll 4 site styled like a UNIX home directory. No theme gem, no framework, no web fonts, no icon CDN. Everything that renders is in this repo. One small script (`assets/js/main.js`) adds extras; every page still works without it.

**Never commit, stage or push.** Leave all changes in the working tree; the owner reviews and commits them.

## Run and check

- `docker compose up`, then http://localhost:4000. It rebuilds on save, and build errors appear in the compose output.
- Changes to `_config.yml` or `_plugins/` need `docker compose restart`.
- Production build, same as CI: `docker compose run --rm site sh -c "bundle install --quiet && JEKYLL_ENV=production bundle exec jekyll build -d /tmp/out"`
- Tests: `docker compose run --rm test`. It starts the site if needed and runs the browser tests in `tests/` against it. CI runs the same command before deploying. Run one file or test with `docker compose run --rm test npx playwright test terminal.spec.js -g games`. Failure screenshots land in `tests/test-results/`.
- Also check visual changes in the browser at desktop width and at mobile width (768px or less).

## Tests

Playwright tests in `tests/`, a few per core feature. They read the page list from `/fs.json`, so new pages, folders and games are covered without editing a test.

| File | Covers |
| --- | --- |
| `site.spec.js` | Every page: status 200, one `<h1>`, no sideways scroll at mobile and desktop width, no broken internal links. The 404 page. Sidebar: current page, Ctrl+B hide, drag resize. Mobile drawer |
| `terminal.spec.js` | Open/close, `ls`, `cat`, `open` across pages, and every game in `~/.games` starts, runs and quits with Ctrl+C |
| `fixtures.js` | `test` fails on any JavaScript error. `readHome()` returns the pages from `/fs.json` |

- Test core behavior through what a visitor sees. Don't test game rules, exact styles or copy, and don't add tests for past bugs.
- When a feature changes, change its test. When it goes away, delete the test.
- The Playwright image tag in `compose.yaml` must match `@playwright/test` in `tests/package.json`. To update: change both, then `docker compose run --rm --no-deps test npm install --package-lock-only`.

## The site is a home directory

File names are URLs and sidebar entries. Menus are named only by their file name (heading, tab and SEO show `~/name`); guides have a `title` for their heading.

| File | Sidebar | URL |
| --- | --- | --- |
| `_menus/whoami.md` | `whoami` (file) | `/whoami/` |
| `_menus/diy.md` | `diy/` (folder) | `/` (set by `permalink`) |
| `_diy/2024-09-21-some-guide.md` | `diy/some-guide.md` | `/diy/some-guide/` |

A menu named like a collection (`diy.md` and `_diy/`) is a folder: the sidebar expands it while you are inside, and its page lists the collection newest first. To add a folder, add a collection to `_config.yml`, a `_<name>/` directory and a `_menus/<name>.md`.

## Map

| Path | Purpose |
| --- | --- |
| `_config.yml` | Site settings, collections and their URLs, kramdown and Sass options |
| `_layouts/default.html` | The only layout: computes the page's `~/path`, then renders the top bar, sidebar tree, resizer, page header, content, footer and the terminal `<dialog>` |
| `_includes/listing.html` | The `ls` of a folder: entries with date, file name, title, description and thumbnail |
| `_plugins/markdown.rb` | Turns `> [!NOTE]` blockquotes into alerts, adds `loading="lazy"` to images |
| `_plugins/menus.rb` | Sets each menu's title to its path (`~/whoami`) for the browser tab and SEO |
| `_menus/*.md` | Top-level entries of `~/`, sorted by `order` |
| `_diy/*.md` | Guides in `~/diy/` |
| `404.md` | Not-found page |
| `fs.json` | The `~/` tree as JSON (`/fs.json`), read by the terminal. Built from the same menus and collections as the sidebar |
| `assets/js/main.js` | The only script: sidebar resize/hide (desktop) and the `pexsh` terminal with its hidden games |
| `assets/css/style.scss` | Entry point; only `@use`s the partials below |
| `_sass/_tokens.scss` | Colors, fonts, sizes and the `$mobile` breakpoint. Restyle the site here |
| `_sass/_base.scss` | Reset and element typography (headings, links, lists, code, images, focus) |
| `_sass/_icons.scss` | Octicons as CSS masks: `<i class="icon icon-<name>" aria-hidden="true"></i>` |
| `_sass/_layout.scss` | Sidebar tree and actions, resizer, page header, main column, top bar, mobile drawer, print |
| `_sass/_components.scss` | `#` markers on content headings, folder listing |
| `_sass/_alert.scss` | Alert boxes |
| `_sass/_syntax.scss` | Code highlighting colors (Rouge) |
| `_sass/_terminal.scss` | The terminal window and game boards |
| `.github/workflows/deploy.yml` | On push to `main`: builds the site and runs the tests, then deploys to GitHub Pages (Settings > Pages > Source must be "GitHub Actions") |
| `tests/` | Browser tests (Playwright), see Tests above |

## Writing content

Pages are plain Markdown. `layout: default` is applied automatically. The page header (path, date, title, description) comes from front matter, so the body starts with text, not a heading.

Guide: `_diy/YYYY-MM-DD-slug.md`. The file name sets the date and the URL.

````markdown
---
title: Short title
description: One sentence, shown under the title, in the listing and in SEO tags.
image: https://...   # listing thumbnail, optional
---

# Introduction

Text...

### What You'll Need

- ...

# Step-by-Step Guide

## Step 1: Do the first thing

1. Do this.
2. Then this:

    ![](https://...){: width="300"}

![](https://...){: width="200"}
![](https://...){: width="200"}

> [!TIP]
> Alerts use GitHub syntax: NOTE, TIP, WARNING or CAUTION.
````

- Headings: `#` for sections, `##` for steps, `###` for sub-sections. They render one level down (`#` is an `<h2>`; the title is the only `<h1>`) and show their Markdown marker.
- Images: `![](url){: width="N"}`. A paragraph of only images is centered, so consecutive image lines sit side by side. Inside a list item, leave a blank line and indent the image by 4 spaces.
- Video: `<figure><video src="..." width="480" controls preload="metadata"></video><figcaption>...</figcaption></figure>`.

Menu: `_menus/name.md`. The file name is its name everywhere: sidebar `name`, heading and tab `~/name`. No `title` needed.

```markdown
---
description: ...     # optional, shown under the heading
order: 2             # position in the sidebar
permalink: /         # optional, only for the home page
---

Text...
```

## Interactive extras (`assets/js/main.js`)

- **Sidebar (desktop):** drag the `.resizer` on its right edge to resize it. The limits are `aria-valuemin`/`aria-valuemax` in the layout. Double-click resets it. Dragging it to the far left, `Ctrl+B` or the "hide" row hides it, and the top bar then appears. Width and hidden state are saved in `localStorage`; an inline script in `<head>` restores them before the first paint.
- **Terminal `pexsh`:** opens with `` ` `` (the key left of `1`), the `>_` buttons, or a click on the blinking cursor. Its files come from `/fs.json`. `help` lists the commands. An open terminal stays open across page changes (`sessionStorage`). On desktop, drag the title bar to move it and the bottom-right grip to resize it. Both are saved in `localStorage`, and double-clicking the title bar resets them.
- **To add a command:** add a function to the `commands` object. It receives the arguments as an array and writes lines with `print(...)`. Add it to `help` too, unless it's a joke: `vim` (read-only: shows the file, `:w` fails with vim's real errors), `:q`, `sudo` and `rm` stay out of `help` to be found.
- **Hidden files:** `HIDDEN` holds files that exist only in the terminal. `ls -a` shows them, and `help` hints that they exist. The games live in `~/.games` and run as `./snake` or `./tetris`. Keep them hidden: don't link them from pages or the sidebar.
- **To add a game:** write a function that returns `{ name, score, help, input(action), tick(), render() }`, then add it to `.games` in `HIDDEN`. `tick()` returns the milliseconds until the next tick. `render()` returns plain text, and `{...}` in it is highlighted. Set `over` when the game is lost.

## Design

- Dark and monochrome. Mono font for headings and UI chrome (sidebar, paths, dates), sans for reading.
- Yellow (`--accent`) only for links, the focus ring, the cursor, the left edge of the current sidebar row and executables in the terminal. Everything else is grey.
- Square corners (`--radius: 4px`). Selection is a subtle grey row with a thin yellow left edge, never a solid block.

## Rules

- Colors, fonts and sizes are CSS variables in `_sass/_tokens.scss`. Reuse them; don't hard-code values.
- Keep CSS lean: style only elements and classes the content actually uses, and delete rules when their markup goes away.
- Icons are Octicons (16px) in the `$icons` map in `_sass/_icons.scss`. To add one, paste its `d` path. Don't add icon fonts or CDNs.
- Interactive elements keep a 44px minimum target (`--tap`) and the global `:focus-visible` ring. Exceptions: sidebar rows are 32px with a mouse and grow to `--tap` under `(pointer: coarse)`, and the desktop-only resizer is a 6px strip (also usable with the arrow keys). Motion respects `prefers-reduced-motion`.
- The mobile drawer is a native `popover` (no script). Keep the sidebar as `<aside popover id="sidebar">`, opened by the top bar button's `popovertarget`. On desktop `main.js` intercepts that button to show the hidden sidebar.
- `$mobile` in `_tokens.scss` must match the `matchMedia` query at the top of `main.js`.
- `main.js` is plain browser JavaScript with no build step and no dependencies. Keep it that way.
- `assets/css/style.scss` is processed by Liquid, so never put `{% %}` or `{{ }}` in it, not even in comments.
- Link to internal pages and assets with `{{ '/path' | relative_url }}`.
- Ruby version: the `ruby:4.0` image in `compose.yaml` must match `ruby-version` in `deploy.yml`.
- Gems are pinned in `Gemfile.lock`. To update them: `docker compose run --rm site bundle update`.
