# Notes for AI agents

A static Jekyll 4 site with no theme gem and no JavaScript framework. Everything that renders is in this repo.

## Run and check

- `docker compose up`, then http://localhost:4000. It rebuilds on save, and build errors appear in the compose output.
- Production build, same as CI: `docker compose run --rm site sh -c "bundle install --quiet && JEKYLL_ENV=production bundle exec jekyll build -d /tmp/out"`
- There are no tests. Verify changes in the browser at desktop width and at mobile width (768px or less).

## Map

| Path | Purpose |
| --- | --- |
| `_config.yml` | Site settings, collections, front matter defaults (`layout`), Sass options, build excludes |
| `_layouts/default.html` | The only layout: head, mobile top bar, sidebar nav, main content, footer |
| `_includes/cards.html` | The card list on the home page (`{% include cards.html %}` in `_menus/home.md`) |
| `_plugins/github_alerts.rb` | Turns `> [!NOTE]` blockquotes into alert boxes |
| `_cards/*.md` | Guides. Output to `/projects/<name>/` and listed on the home page, newest first |
| `_menus/*.md` | Sidebar pages. Output to `/<name>/`, nav sorted by `order` |
| `assets/css/style.scss` | Entry point that only `@use`s the partials below |
| `_sass/_tokens.scss` | Design tokens (`:root` vars) and the `$mobile` breakpoint. Restyle the site here |
| `_sass/_base.scss` | Fonts, reset, element typography (headings, links, lists, code, focus) |
| `_sass/_syntax.scss` | Code highlighting colors (Rouge) |
| `_sass/_layout.scss` | Sidebar, main column, mobile top bar and drawer, print |
| `_sass/_components.scss` | Home page cards and step headings (`h2` in page content) |
| `_sass/_alert.scss` | Alert boxes |
| `assets/js/main.js` | Mobile sidebar toggle, the only script |
| `.github/workflows/deploy.yml` | Builds and deploys to GitHub Pages on push to `main` |

## Writing content

Pages are plain Markdown. `layout: default` is applied automatically.

Card: `_cards/YYYY-MM-DD-slug.md`. The date in the file name is the card's date.

```markdown
---
title: Short title
description: One sentence, shown on the card and in SEO tags.
image: https://...   # card thumbnail, optional
---

# Introduction

Text...

# Step-by-Step Guide

## Step 1: Do the first thing

1. ...

> [!TIP]
> Alerts use GitHub syntax: NOTE, TIP, WARNING or CAUTION.
```

Menu page: `_menus/slug.md`.

```markdown
---
title: NAME          # uppercase, shown in the sidebar
icon: "fas fa-user"  # Font Awesome 7 free icon
order: 3             # position in the sidebar
---

# Heading

Text...
```

In page content, `##` is reserved for step headings (centered). Use `#` for sections and `###` for sub-sections.

## Rules

- Never commit or push. Leave all changes uncommitted; the owner reviews and commits them.
- Colors, fonts and sizes are CSS variables in `_sass/_tokens.scss`. Reuse them; don't hard-code values.
- The mobile breakpoint `$mobile: 768px` in `_tokens.scss` must match the `matchMedia` query in `main.js`.
- Keep CSS lean: style only elements and classes the content actually uses, and delete rules when their markup goes away.
- Interactive elements keep a 44px minimum target (`--tap`) and the global `:focus-visible` ring. Motion respects `prefers-reduced-motion`.
- `assets/css/style.scss` is processed by Liquid, so never put `{% %}` or `{{ }}` in it, not even in comments.
- Link to internal pages and assets with `{{ '/path' | relative_url }}`.
- Ruby version: the `ruby:4.0` image in `compose.yaml` must match `ruby-version` in `deploy.yml`.
- Gems are pinned in `Gemfile.lock`. To update them: `docker compose run --rm site bundle update`.
- Changes to `_config.yml` or `_plugins/` need a server restart: `docker compose restart`.
- Icons come from Font Awesome 7 (CDN with an SRI hash in `default.html`). Updating the version means updating the hash too.
