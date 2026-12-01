# Pexers' GitHub Pages

Personal site with DIY guides for tech and electronics, styled like a UNIX home directory. Built with [Jekyll](https://jekyllrb.com) and published to https://pexers.github.io/me (the root redirects there, leaving `pexers.github.io/<repo>` free for other projects).

## Run it locally

All you need is [Docker](https://www.docker.com).

```sh
docker compose up
```

Open http://localhost:4000/me/. Saving a file rebuilds the site and refreshes the browser.
Press `Ctrl+C` to stop. `docker compose down -v` also deletes the cached gems.

The first run takes about a minute while gems are installed. After that the site starts in a few seconds.

## Test

```sh
docker compose run --rm test
```

Runs the browser tests in [tests/](tests) against the site, starting it first if needed. CI runs the same command before every deploy.

## Add content

| To add... | Create | It appears at |
| --- | --- | --- |
| A guide | `_diy/YYYY-MM-DD-name.md` | `/me/diy/name/`, in the sidebar as `diy/name.md` and in the `/me/diy/` listing |
| A top-level page | `_menus/name.md` | `/me/name/` and in the sidebar as `name` |

Pages are plain Markdown with a short front matter block (guides need a `title` and `description`; menus just an `order`). Copy an existing file and edit it.
Templates, conventions and a map of every file are in [AGENTS.md](AGENTS.md).

## Extras

- Drag the sidebar's right edge to resize it. Drag it all the way left, or press `Ctrl+B`, to hide it.
- Press `` ` `` to open a small terminal over the site's files. Type `help` to see the commands. Some files are hidden. Drag its title bar to move it, and its bottom-right corner to resize it.

## Deploy

Every push to `main` tests, builds and publishes the site with GitHub Actions ([deploy.yml](.github/workflows/deploy.yml)).
One-time setup: **Settings > Pages > Build and deployment > Source: GitHub Actions**. With "Deploy from a branch", GitHub builds the site with its own old Jekyll 3 instead, and the styles don't load.
