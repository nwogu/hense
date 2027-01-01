import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
const db = (input) =>
    execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-XAtq', '-U', 'hense', '-v', 'ON_ERROR_STOP=1'], {
        input,
        encoding: 'utf8',
    }).trim();
const id = randomUUID(),
    u = randomUUID(),
    tag = 'qa' + id.slice(0, 8),
    url = 'https://chatgpt.com/share/' + randomUUID(),
    base = 'http://localhost:8097';
const b = await chromium.launch();
const previous = db('SELECT allow_guests::int FROM chat_access');
try {
    db(`BEGIN;UPDATE chat_access SET allow_guests=false;INSERT INTO users(identity,email,handle,name) VALUES('${u}','${tag}@example.test','${tag}','Reader');
INSERT INTO sources(url) VALUES('${url}');INSERT INTO posts(id,owner,source_url,description) VALUES('${id}','${u}','${url}','${tag}');
INSERT INTO replies(id,post,author,body) SELECT gen_random_uuid(),'${id}','${u}','Reply '||n FROM generate_series(1,65)n;COMMIT;`);
    for (const native of [true, false]) {
        const p = await b.newPage({ viewport: { width: 390, height: 820 } });
        if (!native) await p.addInitScript(() => Object.defineProperty(window, 'navigation', { value: undefined }));
        p.setDefaultTimeout(7500);
        db(`UPDATE sources SET available=true WHERE url='${url}'`);
        await p.goto(base + '/explore?q=' + tag, { waitUntil: 'networkidle' });
        await p.locator('button.chat').click();
        assert.equal(await p.evaluate(() => JSON.parse(sessionStorage.getItem('hense.intent')).id), id);
        await p.getByText('Welcome back').waitFor();
        await p.keyboard.press('Escape');
        await p.locator('button.chat:focus').waitFor();
        assert.equal(await p.evaluate(() => sessionStorage.getItem('hense.intent')), null);
        await p.locator('.commentsToggle').click();
        await p.getByText('Load more replies').click();
        const last = p.locator('.response').nth(64);
        await last.locator('.identity').click();
        await p.getByText('View profile').click();
        await p.waitForURL('**/u/*');
        db(`UPDATE sources SET available=false WHERE url='${url}'`);
        if (native) await p.goBack();
        else await p.getByRole('button', { name: 'Back to feed' }).click();
        await p.waitForURL('**/explore*');
        await p.getByText(/Link unavailable/).waitFor();
        await last.waitFor();
        assert.equal(await p.locator('button.chat').count(), 0);
        assert.ok(await last.evaluate((el) => el.getBoundingClientRect().top < innerHeight), 'lost scroll position');
        await p.close();
    }
    console.log('Guest sign-in, both Back controls, disabled link, deep reply and scroll passed');
} finally {
    await b.close();
    db(
        `BEGIN;UPDATE chat_access SET allow_guests=${previous}::boolean;DELETE FROM posts WHERE id='${id}'; DELETE FROM users WHERE identity='${u}';DELETE FROM sources WHERE url='${url}';COMMIT;`,
    );
}
