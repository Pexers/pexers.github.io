# Pexers' GitHub Pages

Personal site with guides, electronics projects and repair tips, built with [Jekyll](https://jekyllrb.com) and published to https://pexers.github.io.

## Run it locally

All you need is [Docker](https://www.docker.com).

```sh
docker compose up
```

Open http://localhost:4000. Saving a file rebuilds the site and refreshes the browser.
Press `Ctrl+C` to stop. `docker compose down -v` also deletes the cached gems.

The first run takes about a minute while gems are installed. After that the site starts in a few seconds.

## Add content

| To add...                | Create a file in | It appears at              |
| ------------------------ | ---------------- | -------------------------- |
| A guide/project card     | `_cards/`        | `/projects/<file-name>/` and on the home page |
| A sidebar page           | `_menus/`        | `/<file-name>/` and in the sidebar |

Pages are plain Markdown. Step headings are `## Step 1: ...` and alerts use GitHub syntax (`> [!NOTE]`).
Copy an existing file and edit it. The full template is in [AGENTS.md](AGENTS.md#writing-content).

## Project layout

```
_cards/          guide/project pages (Markdown)
_menus/          sidebar pages (Markdown)
_layouts/        default.html, the single page template
_includes/       reusable snippets (cards.html, the home page card list)
_plugins/        github_alerts.rb, renders > [!NOTE] alerts
_sass/           styles, split by concern (_tokens.scss holds colors and sizes)
assets/          css entry point, js, fonts, images
_config.yml      site settings
compose.yaml     local preview
.github/         deploy workflow
```

## Deploy

Every push to `main` builds and publishes the site with GitHub Actions ([deploy.yml](.github/workflows/deploy.yml)).
One-time setup: **Settings > Pages > Build and deployment > Source: GitHub Actions**.
