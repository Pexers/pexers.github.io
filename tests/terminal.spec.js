// The pexsh terminal: opening and closing, the core commands, and the hidden games.
import { test, expect, readHome } from './fixtures.js';

test.beforeEach(async ({ page }) => {
    await page.goto('./');
    await page.keyboard.press('Backquote');
    await expect(page.locator('#terminal-input')).toBeFocused();
});

async function run(page, line) {
    await page.locator('#terminal-input').fill(line);
    await page.locator('#terminal-input').press('Enter');
}
const output = (page) => page.locator('.terminal-output');
const lastLine = (page) => page.locator('.terminal-output > div').last();

test('` opens the terminal in the current folder, Esc closes it', async ({ page, request }) => {
    const { folders } = await readHome(request);
    const path = (await page.locator('.topbar-path').textContent()).trim();
    const isFolder = folders.some(([name]) => path === `~/${name}`);
    const folder = isFolder ? path : path.slice(0, path.lastIndexOf('/')) || '~';
    await expect(page.locator('.terminal-prompt .t-path')).toHaveText(folder);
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

test('every game in ~/.games takes over the screen, runs, and quits with Ctrl+C', async ({ page }) => {
    const prompt = page.locator('#terminal-input');
    await run(page, 'ls ~/.games');
    await expect(lastLine(page)).not.toContainText('ls ~/.games');
    const games = (await lastLine(page).innerText()).split(/\s+/).filter(Boolean);
    expect(games.length).toBeGreaterThan(0);

    for (const game of games) {
        await run(page, `~/.games/${game}`);
        const board = page.locator('.game');
        await expect(board, game).toBeVisible();
        await expect(prompt, game).toBeHidden();
        const start = await board.innerText();
        await expect.poll(() => board.innerText(), { message: `${game} board changes on its own` }).not.toBe(start);

        await page.keyboard.press('Control+c');
        await expect(board, game).toHaveCount(0);
        await expect(lastLine(page)).toContainText('Score');
        await expect(prompt).toBeFocused();
    }
});

test('vim takes over the screen and edits, but only :q! leaves with changes', async ({ page }) => {
    const prompt = page.locator('#terminal-input');
    const vim = page.locator('.vim-page');
    await run(page, 'vim ~/.bashrc');
    await expect(vim).toContainText('.bashrc');
    await expect(page.locator('.terminal-output')).toBeHidden();

    await page.keyboard.press('i');
    await page.keyboard.type('hello ');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(vim).toContainText('hello # ~/.bashrc');

    await page.keyboard.type(':q');
    await page.keyboard.press('Enter');
    await expect(page.locator('.vim-status')).toContainText('E37');

    await page.keyboard.type(':q!');
    await page.keyboard.press('Enter');
    await expect(vim).toHaveCount(0);
    await expect(prompt).toBeFocused();
});
