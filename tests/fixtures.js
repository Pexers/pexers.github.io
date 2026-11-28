import { test as base, expect } from '@playwright/test';

// Every test fails if a page throws a JavaScript error.
export const test = base.extend({
    page: async ({ page }, use) => {
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await use(page);
        expect(errors, 'JavaScript errors').toEqual([]);
    },
});
export { expect };

// The site's pages, read from /fs.json (the same tree the sidebar and the terminal show).
export async function readHome(request) {
    const { home } = await (await request.get('/fs.json')).json();
    const entries = Object.entries(home);
    const folders = entries.filter(([, node]) => node.files);
    const urls = entries.flatMap(([, node]) => [node.url, ...Object.values(node.files ?? {}).map((file) => file.url)]);
    return { home, folders, urls };
}
