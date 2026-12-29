import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

export async function testSocial(p, browser) {
    const tag = randomUUID().replaceAll('-', '').slice(0, 14);
    const sql = (input) =>
        execFileSync(
            'docker',
            ['compose', 'exec', '-T', 'db', 'psql', '-XAtq', '-U', 'hense', '-v', 'ON_ERROR_STOP=1'],
            { input, encoding: 'utf8' },
        ).trim();
    const source = 'https://example.test/' + tag;
    const id = sql(
        `BEGIN;INSERT INTO sources(url) VALUES ('${source}');INSERT INTO users(name,handle,email,bio) VALUES('River','river${tag}','${tag}@example.test','Making small tools with AI');INSERT INTO posts(owner,source_url,description) SELECT identity,'${source}','A new reader' FROM users WHERE handle='river${tag}' RETURNING id;COMMIT;`,
    );
    const url = 'http://localhost:8097/p/' + id;
    const btn = (name) => p.getByRole('button', { name, exact: true }).first();
    const guest = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    guest.setDefaultTimeout(5000);
    try {
        await p.goto(url, { waitUntil: 'networkidle' });
        await btn('Like').click();
        await btn('Unlike').waitFor();
        await p.locator('article .identity').hover();
        await p.locator('.profileBubble button').click();
        await p.locator('.profileBubble button[aria-pressed=true]').waitFor();
        if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/hover.png' });
        await p.keyboard.press('Escape');
        await p.mouse.move(0, 0);
        const send = async (text, n) => {
            const form = p.locator('.replyBox').last();
            await form.locator('input').fill(text);
            await form.locator('button').click();
            await p.locator('.response').nth(n).waitFor();
        };
        await send('How did you get started?', 0);
        await btn('Reply').click();
        await send('I started with a reading list.', 1);
        await p.locator('.replyLinks').last().getByText('Reply', { exact: true }).click();
        await p.locator('.replyBox input').last().fill('Can you share it?');
        await btn('Hide threads').click();
        await btn('Show threads').click();
        assert.equal(await p.locator('.replyBox input').last().inputValue(), 'Can you share it?');
        await send('Can you share it?', 2);
        await p.locator('.response').last().hover();
        assert.equal(await p.locator('.related').count(), 1);
        if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/thread.png' });
        await btn('Hide 2 replies').click();
        assert.equal(await p.locator('.response').count(), 1);
        await btn('Show 2 replies').click();
        await guest.goto(url, { waitUntil: 'networkidle' });
        assert.equal(await guest.locator('.response').count(), 3);
        assert.equal(await guest.locator('[aria-label="Like"]').innerText(), '1');
        if (process.env.SHOTS) await guest.screenshot({ path: process.env.SHOTS + '/discussion.png', fullPage: true });
        await guest.locator('.response .identity').last().tap();
        await guest.locator('.profileBubble').waitFor();
        assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth), 390);
        await guest
            .locator('h1')
            .first()
            .evaluate((n) => n.ownerDocument.body.click());
        await guest.getByRole('button', { name: 'Like', exact: true }).click();
        await guest.locator('dialog[open]').waitFor();
        await p.locator('.replyLinks').last().getByText('Reply', { exact: true }).click();
        await p.locator('.replyBox input').last().fill('Previous member draft');
        await btn('My profile').click();
        await btn('Edit profile').click();
        await btn('Sign out').click();
        await p.waitForURL('http://localhost:8097/');
        await p.goto(url, { waitUntil: 'networkidle' });
        await p.locator('.replyLinks').last().getByText('Reply', { exact: true }).click();
        await p.locator('.replyBox input').last().fill('Held through sign in');
        await p.locator('.replyBox button').last().click();
        await btn('Sign in with a passkey').click();
        await p.locator('dialog button.cta').click();
        await p.locator('.replyText input').waitFor();
        assert.equal(await p.locator('.replyText input').inputValue(), 'Held through sign in');
        assert.equal(await p.locator('.response').count(), 3);
        await btn('Switch saved draft').click();
        assert.equal(await p.locator('.replyText input').inputValue(), 'Previous member draft');
        await btn('Switch saved draft').click();
        assert.equal(await p.locator('.replyText input').inputValue(), 'Held through sign in');
        await p.locator('.replyText .replyBox button').click();
        await p.locator('.response').nth(3).waitFor();
        await btn('Likes').click();
        await p.locator('a[href="/p/' + id + '"]').waitFor();
        await btn('Unlike').click();
        await p.locator('article').waitFor({ state: 'detached' });
        await btn('Home').click();
        await btn('Following').click();
        await p.waitForURL('**/following');
        await p.locator('article .identity').first().click();
        await p.waitForURL('**/u/river' + tag);
        await p.locator('.section .mini').click();
        await p.locator('.section .mini[aria-pressed=false]:enabled').waitFor();
        assert.equal(
            sql("SELECT count(*) FROM follows f JOIN users u ON u.identity=f.target WHERE u.handle='river" + tag + "'"),
            '0',
        );
        await p.goto('http://localhost:8097/following', { waitUntil: 'networkidle' });
        assert.equal(await p.locator('article').count(), 0);
        console.log('FOLLOW, LIKES, THREADS AND TOUCH OK');
    } finally {
        await guest.close();
        sql(
            `DELETE FROM posts WHERE id='${id}'; DELETE FROM sources WHERE url='${source}';DELETE FROM users WHERE handle='river${tag}';`,
        );
    }
}
