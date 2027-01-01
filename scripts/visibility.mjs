import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

const base = process.env.BASE || 'http://localhost:8097';
const marker = randomUUID();
const url = 'https://chatgpt.com/share/' + marker;
function sql(input) {
    return execFileSync(
        'docker',
        ['compose', 'exec', '-T', 'db', 'psql', '-XAtq', '-v', 'ON_ERROR_STOP=1', '-U', 'hense'],
        { input, encoding: 'utf8' },
    ).trim();
}
const id = sql(`BEGIN; INSERT INTO sources(url,checked_at) VALUES ('${url}',now()-interval '2 days');
INSERT INTO posts(handle,source_url,original_url,description) VALUES ('test','${url}','${url}?view=privateMarker#step-2','Preserved description') RETURNING id; COMMIT;`);
try {
    for (const visible of [true, false, true]) {
        sql(`UPDATE sources SET available=${visible} WHERE url='${url}'`);
        const html = await (await fetch(base + '/p/' + id)).text();
        assert.ok(html.includes('Preserved description'));
        assert.ok(!html.includes(marker));
        assert.equal(html.includes(url), false);
        assert.ok(!html.includes('privateMarker'));
        assert.equal(html.includes('Open chat'), visible);
        const direct = await fetch(base + '/original/' + id, { redirect: 'manual' });
        assert.equal(direct.status, visible ? 302 : 404);
        assert.equal(direct.headers.get('location'), visible ? url + '?view=privateMarker#step-2' : null);
        if (visible) assert.equal(direct.headers.get('referrer-policy'), 'no-referrer');
        const props = await fetch(base + '/p/' + id, {
            headers: { 'X-Inertia': 'true', 'X-Inertia-Version': html.match(/"version":"([^"]+)"/)[1] },
        });
        assert.equal(props.status, 200);
        const payload = await props.json();
        assert.equal(payload.props.posts[0].source, visible ? '/original/' + id : '');
        assert.equal(JSON.stringify(payload).includes(url), false);
        assert.equal(html.includes('Link unavailable'), !visible);
        const search = await (await fetch(base + '/explore?q=' + marker)).text();
        assert.ok(!search.includes('Preserved description'));
        assert.ok(!('messages' in payload.props.posts[0]));
    }
    try {
        sql('UPDATE chat_access SET allow_guests=false');
        const blocked = await fetch(base + '/original/' + id, { redirect: 'manual' });
        assert.equal(blocked.status, 401);
        assert.equal(blocked.headers.get('location'), null);
        assert.ok(!(await (await fetch(base + '/p/' + id)).text()).includes('/original/' + id));
    } finally {
        sql('UPDATE chat_access SET allow_guests=true');
    }
    const raw = async (path) => (await fetch(base + path)).text();
    const head = async (path) => (await raw(path)).split('</head>')[0];
    const page = await head('/p/' + id);
    assert.equal(page.match(/<title /g)?.length, 1);
    assert.match(page, /Preserved description · @test on Hense/);
    assert.equal(page.match(/type="application\/ld\+json"/g)?.length, 1);
    assert.match(page, /"@type":"SocialMediaPosting"/);
    assert.match(page, /name="twitter:card" content="summary_large_image"/);
    assert.ok(page.includes('https://hense.social/og/post/' + id + '.png'));
    const image = await fetch(base + '/og/post/' + id + '.png');
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.equal(image.headers.has('set-cookie'), false);
    const png = Buffer.from(await image.arrayBuffer());
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
    assert.equal((await fetch(image.url, { headers: { 'If-None-Match': image.headers.get('etag') } })).status, 304);
    assert.ok((await raw('/sitemap.xml')).includes('/p/' + id));
    assert.match(await head('/explore?q=' + marker), /noindex, follow/);
    assert.match(await head('/explore?tool=Codex'), /Explore Codex projects/);
    sql(`UPDATE posts SET description='' WHERE id='${id}'`);
    assert.ok(!(await head('/p/' + id)).includes(marker));
    sql(`UPDATE sources SET available=false WHERE url='${url}'`);
    assert.ok(!(await head('/p/' + id)).includes(marker));
    sql(`UPDATE posts SET removed=true WHERE id='${id}'`);
    assert.equal((await fetch(image.url)).status, 404);
    assert.ok(!(await raw('/sitemap.xml')).includes('/p/' + id));
    console.log('URL checks, revocation, search and restoration passed');
} finally {
    sql(`BEGIN; DELETE FROM posts WHERE id='${id}'; DELETE FROM sources WHERE url='${url}'; COMMIT;`);
}
