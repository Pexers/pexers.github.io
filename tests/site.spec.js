// Pages and layout: every page renders and fits the screen, and the sidebar works on desktop and mobile.
import { test, expect, readHome } from './fixtures.js';

const mobile = { width: 390, height: 844 };

test('every page renders, fits the screen and links to pages that exist', async ({ page, request }) => {
    const { urls } = await readHome(request);
    const links = new Set();
    for (const url of urls) {
        for (const viewport of [mobile, { width: 1280, height: 800 }]) {
            await page.setViewportSize(viewport);
            const response = await page.goto(url);
            expect(response.status(), url).toBe(200);
            await expect(page.locator('h1'), url).toHaveCount(1);
            const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
            expect(fits, `${url} scrolls sideways at ${viewport.width}px`).toBe(true);
        }
        const hrefs = await page.locator('a[href]').evaluateAll((anchors) =>
            anchors.filter((a) => a.origin === location.origin).map((a) => a.pathname));
        hrefs.forEach((href) => links.add(href));
    }
    for (const href of links) expect((await request.get(href)).status(), `broken link ${href}`).toBe(200);
});

test('a missing page shows the 404 page', async ({ page }) => {
    const response = await page.goto('no-such-page/');
    expect(response.status()).toBe(404);
    await expect(page.locator('h1')).toBeVisible();
});

test('the sidebar highlights the current page and opens its folder', async ({ page, request }) => {
    const [, folder] = (await readHome(request)).folders[0];
    const file = Object.values(folder.files)[0];
    await page.goto(file.url);
    await expect(page.locator('.sidebar [aria-current="page"]')).toHaveAttribute('href', file.url);
    await expect(page.locator('.sidebar .is-open')).toHaveAttribute('href', folder.url);
});

test('Ctrl+B hides the sidebar until it is shown again, across reloads', async ({ page }) => {
    const sidebar = page.locator('#sidebar');
    const topbar = page.locator('.topbar');
    await page.goto('./');
    await expect(sidebar).toBeVisible();
    await expect(topbar).toBeHidden();

    await page.keyboard.press('Control+b');
    await expect(sidebar).toBeHidden();
    await page.reload();
    await expect(sidebar).toBeHidden();

    await topbar.getByRole('button', { name: 'Navigation menu' }).click();
    await expect(sidebar).toBeVisible();
    await expect(topbar).toBeHidden();
});

test('dragging the sidebar edge resizes it within its limits, across reloads', async ({ page }) => {
    const resizer = page.locator('.resizer');
    await page.goto('./');
    const max = Number(await resizer.getAttribute('aria-valuemax'));
    const box = await resizer.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(max + 300, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(resizer).toHaveAttribute('aria-valuenow', String(max));

    await page.reload();
    expect((await page.locator('#sidebar').boundingBox()).width).toBe(max);
});

test.describe('mobile', () => {
    test.use({ viewport: mobile, hasTouch: true });

    test('the top bar opens the sidebar as a drawer, and the terminal', async ({ page }) => {
        const sidebar = page.locator('#sidebar');
        await page.goto('./');
        await expect(sidebar).toBeHidden();
        await page.getByRole('button', { name: 'Navigation menu' }).tap();
        await expect(sidebar).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(sidebar).toBeHidden();

        await page.getByRole('button', { name: 'Open the terminal' }).tap();
        await expect(page.locator('#terminal')).toBeVisible();
    });
});
