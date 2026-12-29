import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const base = process.env.BASE || 'http://localhost:8097';
const browser = await chromium.launch();
try {
    for (const width of [1390, 1024, 800, 390, 320]) {
        const p = await browser.newPage({ viewport: { width, height: 820 } });
        p.setDefaultTimeout(4500);
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        await p.goto(base, { waitUntil: 'networkidle' });
        if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + width + '.png' });
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width);
        const repo = p.getByRole('link', { name: 'Open source on GitHub' });
        assert.equal(await repo.count(), width > 920 ? 1 : 0);
        const href = await p.locator('article:has(.chat) .permalink').first().getAttribute('href');
        const card = p.locator(`article:has(.permalink[href="${href}"])`);
        assert.ok(
            await p
                .locator('.nav button')
                .first()
                .evaluate((n) => n.scrollWidth <= n.clientWidth),
        );
        assert.equal(await card.getByText('Open post', { exact: true }).count(), 0);
        await card.getByRole('button', { name: 'Share' }).click();
        await p.getByRole('dialog', { name: 'Share post' }).waitFor();
        await p.keyboard.press('Escape');
        assert.equal(p.url(), base + '/');
        assert.ok(
            await card.locator('.chat').evaluate((el) => el.scrollWidth <= el.clientWidth && el.clientHeight >= 44),
        );
        const link = await card.locator('.permalink').getAttribute('href');
        await card.locator('.postbody').click();
        await p.waitForURL(base + link);
        await p.reload();
        assert.equal(await p.locator('article').count(), 1);
        await p.goto(base + '/explore?q=ChatGPT');
        await p.locator('article').first().waitFor();
        assert.equal(await repo.count(), 1);
        assert.equal(await repo.getAttribute('href'), 'https://github.com/nwogu/hense');
        assert.equal(await repo.getAttribute('target'), '_blank');
        assert.equal(await repo.evaluate((a) => a.closest('aside') !== null), width > 920);
        assert.equal(await repo.locator('span').isVisible(), width > 920);
        if (width <= 920) assert.ok((await repo.boundingBox()).width >= 44);
        await p.fill('input', 'no-such-post-abcxyz');
        await p.getByRole('button', { name: 'Search', exact: true }).click();
        await p.getByText('No matches').waitFor();
        assert.deepEqual(errors, []);
        console.log(width, 'passed');
        await p.close();
    }
    const p = await browser.newPage({ javaScriptEnabled: false });
    await p.goto(base);
    await p.locator('article .chat').first().waitFor();
    for (const path of ['/favicon.ico', '/favicon.svg', '/apple-touch-icon.png']) {
        const link = p.locator(
            `head link[rel~="icon"][href^="${path}"], head link[rel="apple-touch-icon"][href^="${path}"]`,
        );
        const response = await p.request.get(new URL(await link.getAttribute('href'), base).href);
        assert.equal(response.status(), 200, path);
        assert.match(response.headers()['content-type'], /^image\//, path);
    }
    assert.equal((await p.goto(base + '/p/missing')).status(), 404);
    console.log('Server HTML and 404 passed');
} finally {
    await browser.close();
}
