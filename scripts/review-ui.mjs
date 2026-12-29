import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const base = 'http://localhost:8097';
const sql = (input) =>
    execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-XAtq', '-U', 'hense', '-v', 'ON_ERROR_STOP=1'], {
        input,
        encoding: 'utf8',
    }).trim();

export async function reviewUI(p, handle) {
    const tag = randomUUID().slice(0, 8),
        other = 'qa_' + tag,
        noPosts = 'empty_' + tag,
        source = 'https://chatgpt.com/share/' + randomUUID();
    const id = randomUUID(),
        target = randomUUID(),
        reply = randomUUID(),
        own = randomUUID();
    const tags = ['GPT-5', 'Claude Sonnet 4.6', 'Gemini 3 Pro'];
    const viewer = sql("SELECT identity FROM users WHERE handle='" + handle + "'");
    assert.match(viewer, /^[a-f0-9-]{36}$/);
    const btn = (name) => p.getByRole('button', { name, exact: true }).first();
    const go = async (path) => {
        const r = await p.goto(base + path, { waitUntil: 'networkidle' });
        assert.equal(r.status(), 200, path);
    };
    sql(`BEGIN;
 INSERT INTO users(identity,email,handle,name) VALUES ('${target}','${other}@example.test','${other}','River'),(gen_random_uuid(),'${noPosts}@example.test','${noPosts}','Lake');
 INSERT INTO sources(url) VALUES('${source}');
 INSERT INTO posts(id,owner,source_url,description) VALUES('${id}','${target}','${source}','Claude ${tag}'),('${own}','${viewer}','${source}','Own ${tag}');
 UPDATE posts SET models='${JSON.stringify(tags)}' WHERE id='${own}';
 INSERT INTO replies(id,post,author,body) SELECT gen_random_uuid(),'${own}','${viewer}','Test '||n FROM generate_series(1,42) n;
 INSERT INTO replies(id,post,author,body) VALUES('${reply}','${own}','${target}','New message ${tag}');
 INSERT INTO replies(id,post,author,parent,body) VALUES(gen_random_uuid(),'${own}','${viewer}','${reply}','Hidden child ${tag}');
 COMMIT;`);
    try {
        const repo = p.getByRole('link', { name: 'Open source on GitHub' });
        assert.equal(await repo.getAttribute('href'), 'https://github.com/nwogu/hense');
        await p.setViewportSize({ width: 390, height: 844 });
        for (const q of [noPosts, '@' + noPosts]) {
            await go('/explore?q=' + q);
            await p.locator('.matches a[href="/u/' + noPosts + '"]').waitFor();
        }
        assert.equal(await repo.getAttribute('href'), 'https://github.com/nwogu/hense');
        const avatar = await p.getByRole('button', { name: 'My profile' }).boundingBox();
        const icon = await repo.boundingBox();
        assert.ok(icon.x + icon.width <= avatar.x + 1);
        await go('/u/' + other);
        await btn('Profile options').click();
        await btn('Block @' + other).click();
        sql(
            `BEGIN;UPDATE users SET handle='${other}x' WHERE identity='${target}'; UPDATE users SET handle='${other}' WHERE handle='${noPosts}';COMMIT;`,
        );
        await btn('Block account').click();
        await p
            .locator('dialog[open]')
            .getByText(/profile is unavailable/i)
            .waitFor();
        assert.equal(sql(`SELECT count(*) FROM blocks WHERE member='${viewer}'`), '0');
        sql(
            `BEGIN;UPDATE users SET handle='${noPosts}' WHERE handle='${other}'; UPDATE users SET handle='${other}' WHERE identity='${target}';COMMIT;`,
        );
        await go('/explore?tool=Claude');
        const search = p.getByRole('searchbox');
        await search.fill(tag);
        await search.press('Enter');
        await p.waitForURL((u) => u.searchParams.get('q') === tag);
        assert.equal(new URL(p.url()).searchParams.get('tool'), 'Claude');
        await p.locator('.toolStrip').getByText('ChatGPT', { exact: true }).click();
        await p.waitForURL((u) => u.searchParams.get('tool') === 'ChatGPT');
        assert.equal(new URL(p.url()).searchParams.get('q'), tag);
        await p.locator('.toolStrip').getByText('ChatGPT', { exact: true }).click();
        await p.waitForURL((u) => !u.searchParams.has('tool'));
        assert.equal(new URL(p.url()).searchParams.get('q'), tag);
        await go('/explore?tool=Claude');
        assert.equal(await p.getByText('Claude ' + tag).count(), 0);
        await go('/explore?q=' + tag);
        assert.ok(await p.locator('.toolStrip').isVisible());
        const card = p.locator('article').filter({ hasText: 'Claude ' + tag });

        await card.locator('.commentsToggle').click();
        await card.locator('.permalink').click();
        await p.waitForURL('**/p/' + id);
        await btn('Back to feed').click();
        await card.locator('a.chat').waitFor();
        await p.locator('.discussion').waitFor();
        assert.equal(p.url(), base + '/explore?q=' + tag);
        await go('/p/' + own);
        const compact = p.locator('a.chat');
        assert.equal(await compact.getAttribute('target'), '_blank');
        assert.deepEqual(await compact.locator('.chatModels span').allTextContents(), tags);
        assert.ok(await compact.evaluate((card) => card.scrollWidth === card.clientWidth));
        assert.equal(await compact.getAttribute('href'), '/original/' + own);
        assert.equal(await p.locator('.response').count(), 40);
        await btn('Load more replies').click();
        await p.locator('.response').nth(43).waitFor();
        await p.route('**/replies/' + own + '*', (r) => r.abort(), { times: 1 });
        await p.locator('.replyBox input').first().fill('Once only');
        await btn('Send reply').click();
        await p.getByText(/Reply sent/).waitFor();
        assert.equal(await p.locator('.replyBox input').first().inputValue(), '');
        assert.equal(sql(`SELECT count(*) FROM replies WHERE post='${own}' AND body='Once only'`), '1');
        await btn('Notifications').click();
        await p.getByText('New message ' + tag).click();
        await p.locator('#reply-' + reply).waitFor();
        await go('/p/' + id);
        const active = () => sql(`SELECT count(*) FROM reads WHERE member='${viewer}'`);
        await p.request.get(base + '/original/' + own, { maxRedirects: 0 });
        await p.request.get(base + '/original/' + id, { maxRedirects: 0, headers: { 'Sec-Purpose': 'prefetch' } });
        assert.equal(active(), '0');
        const fullChat = p.getByRole('link', { name: /Open chat/ });
        assert.equal(await fullChat.getAttribute('href'), '/original/' + id);
        const original = await p.request.get(base + '/original/' + id, { maxRedirects: 0 });
        assert.ok([302, 303].includes(original.status()), 'member redirect ' + original.status());
        assert.equal(original.headers().location, source);
        const exact = source + '?view=a%2Bb&lang=en&lang=fr#turn-3';
        assert.equal(active(), '1');
        const publish = (url, models = []) =>
            p.evaluate(
                async ({ url, models }) => {
                    const csrf = JSON.parse(document.querySelector('[data-page]').textContent).props.csrf;
                    const response = await fetch('/write/publish', {
                        method: 'POST',
                        headers: {
                            'X-CSRF-TOKEN': csrf,
                            'Content-Type': 'application/json',
                            Accept: 'application/json',
                        },
                        body: JSON.stringify({ url, models }),
                    });
                    return response.json();
                },
                { url, models },
            );
        assert.deepEqual(await publish(source + '?changed=1'), { existing: true, id: own });
        for (const invalid of [
            '',
            source + '?token=private',
            source.replace('.com/', '.com.example/'),
            source.replace('https', 'http'),
        ])
            assert.ok((await publish(invalid)).error);
        assert.equal((await publish(exact, [...tags, 'GPT-4o'])).error, 'Choose up to 3 model tags.');
        assert.deepEqual(await publish(exact, tags), { existing: true, id: own });
        sql(`UPDATE posts SET original_url='${exact}' WHERE id='${id}'`);
        const open = () => p.request.get(base + '/original/' + id, { maxRedirects: 0 });
        assert.equal((await open()).headers().location, exact);
        sql(`UPDATE posts SET original_url='${source}?token=private' WHERE id='${id}'`);
        assert.equal((await open()).status(), 404);
        sql(`UPDATE posts SET original_url='${exact}' WHERE id='${id}'`);
        sql(`UPDATE sources SET available=false WHERE url='${source}'`);
        assert.equal((await p.request.get(base + '/original/' + id, { maxRedirects: 0 })).status(), 404);
        sql(`UPDATE sources SET available=true WHERE url='${source}'`);
        assert.equal(await p.locator('link[rel=canonical]').getAttribute('href'), 'https://hense.social/p/' + id);
        await btn('Share').click();
        assert.match(await p.getByText('Share on X').first().getAttribute('href'), /intent\/tweet/);
        await p.keyboard.press('Escape');
        await btn('Post options').click();
        await btn('Report post').click();
        await p.getByLabel('Report reason').fill('Review ' + tag);
        await btn('Submit report').click();
        await p.getByText('Report submitted.').waitFor();
        await p.keyboard.press('Escape');
        await btn('Post options').click();
        await btn('Block @' + other).click();
        await btn('Block account').click();
        await p.waitForURL('**/blocked');
        await go('/notifications');
        assert.equal(await p.getByText('New message ' + tag).count(), 0);
        await go('/explore?q=' + tag);
        assert.equal(await card.count(), 0);
        const response = await p.request.get(base + '/replies/' + own + '?offset=40');
        assert.equal(response.status(), 200);
        const data = await response.text();
        assert.ok(data.includes('Once only'));
        assert.ok(!data.includes('Hidden child') && !data.includes('New message'));
        await go('/blocked');
        await btn('Unblock').click();
        await p.getByText('No blocked accounts').waitFor();
        assert.equal((await p.request.get(base + '/moderation')).status(), 403);
        sql(`UPDATE users SET moderator=true WHERE identity='${viewer}'`);
        await go('/moderation');
        const item = p.locator('.section').filter({ hasText: 'Review ' + tag });
        p.once('dialog', (d) => d.accept());
        await item.getByText('Remove post').click();
        await item.waitFor({ state: 'detached' });
        assert.equal((await p.request.get(base + '/p/' + id)).status(), 404);
        assert.equal(sql(`SELECT decision FROM reports WHERE post='${id}' AND reviewer='${viewer}'`), 'remove');
        console.log(
            'Search, navigation, reply paging, offline refresh, notifications, sharing, blocking and moderation passed',
        );
    } finally {
        sql(
            `BEGIN;DELETE FROM moderation_log WHERE reviewer='${viewer}';DELETE FROM posts WHERE id IN ('${own}','${id}');DELETE FROM sources WHERE url='${source}';DELETE FROM users WHERE email IN ('${other}@example.test','${noPosts}@example.test');UPDATE users SET moderator=false WHERE identity='${viewer}';COMMIT;`,
        );
    }
}
