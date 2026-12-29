import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const marker = randomUUID();
const sql = (input) =>
    execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-XAtq', '-v', 'ON_ERROR_STOP=1', '-U', 'hense'], {
        input,
        encoding: 'utf8',
    });
const b = await chromium.launch();
try {
    sql(`WITH seeds AS (INSERT INTO sources(url) SELECT 'https://cursor.com/s/${marker}_'||n FROM generate_series(1,27) n RETURNING url)
 INSERT INTO posts(handle,source_url,description,published_at)
 SELECT 'test',url,'${marker}', now() FROM seeds;`);
    const p = await b.newPage();
    p.setDefaultTimeout(5000);
    p.on('pageerror', (e) => console.error(e.message));
    await p.goto('http://localhost:8097/explore?q=' + marker, { waitUntil: 'networkidle' });
    assert.equal(await p.locator('article').count(), 25);
    const more = p.getByRole('link', { name: 'Load more' });
    const nextURL = await more.getAttribute('href');
    assert.ok(nextURL.includes('after=') && nextURL.includes(marker));
    const nextHTML = await (await p.request.get('http://localhost:8097' + nextURL)).text();
    assert.equal((nextHTML.match(/<article /g) || []).length, 2);
    await more.click();
    await p.locator('article').nth(26).waitFor();
    const ids = await p.locator('article .permalink').evaluateAll((nodes) => nodes.map((n) => n.href));
    assert.equal(new Set(ids).size, 27);
    assert.equal(await p.getByText('Load more').count(), 0);
    assert.equal(await p.locator('article button.chat .chatOpen').count(), 27);
    console.log('Paging, tied timestamps and source-only cards passed');
} finally {
    sql(
        `DELETE FROM posts WHERE description='${marker}';DELETE FROM sources WHERE url LIKE 'https://cursor.com/s/${marker}_%';`,
    );
    await b.close();
}
