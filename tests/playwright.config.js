// Browser tests for the site. Run them with `docker compose run --rm test` (see compose.yaml).
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
    testDir: '.',
    fullyParallel: true,
    reporter: 'list',
    use: {
        ...devices['Desktop Chrome'],
        baseURL: process.env.BASE_URL ?? 'http://localhost:4000/me/',
        screenshot: 'only-on-failure', // saved in tests/test-results/
    },
});
