// The pexsh terminal: opening and closing, the core commands, and the hidden games.
import { test, expect, readHome } from './fixtures.js';

test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Backquote');
    await expect(page.locator('#terminal-input')).toBeFocused();
});

async function run(page, line) {
    await page.locator('#terminal-input').fill(line);
    await page.locator('#terminal-input').press('Enter');
}
const output = (page) => page.locator('.terminal-output');
const lastLine = (page) => page.locator('.terminal-output > div').last();

test('` opens the terminal in the current folder, Esc closes it', async ({ page }) => {
    const path = (await page.locator('.topbar-path').textContent()).trim();
    await expect(page.locator('.terminal-prompt')).toContainText(path);
    await expect(output(page)).toContainText('help');

    await page.keyboard.press('Escape');
    await expect(page.locator('#terminal')).toBeHidden();
});

test('ls, cat and open work on the site files, and the terminal follows to the new page', async ({ page, request }) => {
    const { home, folders } = await readHome(request);
    const [folderName, folder] = folders[0];
    const [fileName, file] = Object.entries(folder.files)[0];

    await run(page, 'ls ~');
    for (const [name, node] of Object.entries(home)) await expect(lastLine(page)).toContainText(node.files ? `${name}/` : name);

    await run(page, `cat ~/${folderName}/${fileName}`);
    await expect(output(page)).toContainText(file.title);

    await run(page, 'no-such-command');
    await expect(lastLine(page)).toContainText('command not found');

    await run(page, `open ~/${folderName}/${fileName}`);
    await page.waitForURL(file.url);
    await expect(page.locator('#terminal')).toBeVisible();
    await expect(output(page)).toContainText('no-such-command');
});

test('every game in ~/.games starts, runs, and quits with Ctrl+C', async ({ page }) => {
    const terminal = page.locator('#terminal');
    await run(page, 'ls ~/.games');
    const games = (await lastLine(page).innerText()).split(/\s+/).filter(Boolean);
    expect(games.length).toBeGreaterThan(0);

    for (const game of games) {
        await run(page, `~/.games/${game}`);
        await expect(terminal, game).toHaveClass(/is-playing/);
        const board = page.locator('.game').last();
        const start = await board.innerText();
        await expect.poll(() => board.innerText(), { message: `${game} board changes on its own` }).not.toBe(start);

        await page.keyboard.press('Control+c');
        await expect(terminal, game).not.toHaveClass(/is-playing/);
        await expect(lastLine(page)).toContainText('Score');
        await expect(page.locator('#terminal-input')).toBeFocused();
    }
});
