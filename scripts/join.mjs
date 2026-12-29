import { reviewUI } from './review-ui.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { unlinkSync } from 'node:fs';
const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 1250, height: 850 } });
const c = await p.context().newCDPSession(p);
await c.send('WebAuthn.enable');
const add = () =>
    c.send('WebAuthn.addVirtualAuthenticator', {
        options: {
            protocol: 'ctap2',
            transport: 'internal',
            hasResidentKey: true,
            hasUserVerification: true,
            isUserVerified: true,
            automaticPresenceSimulation: true,
        },
    });
const first = await add();
p.setDefaultTimeout(10000);
p.on('pageerror', (e) => console.log(e.message));
p.on('response', async (r) => {
    if (r.request().method() === 'POST')
        console.log(r.url(), r.status(), r.ok() ? '' : (await r.text().catch(() => '')).slice(0, 125));
});
const stamp = randomUUID().replaceAll('-', '').slice(0, 14),
    handle = 'qatest' + stamp,
    email = handle + '@example.test';
const click = (name) => p.getByRole('button', { name, exact: true }).click();
const input = (name, value) => p.getByLabel(name, { exact: true }).fill(value);
async function checkCounter(field, limit, shot) {
    const counter = p.locator('.characterCounter');
    const start = limit * 0.9;
    const sample = 'I asked the model to find the next episode and load the matching subtitles. '.repeat(30);
    await field.fill(sample.slice(0, start - 1));
    assert.equal(await counter.count(), 0);
    await field.fill(sample.slice(0, start));
    assert.equal(await counter.locator('[aria-hidden]').textContent(), limit / 10 + ' left');
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + shot + '.png' });
    await field.fill(sample.slice(0, limit));
    assert.equal(await counter.getAttribute('data-full'), 'true');
    await field.press('End');
    await field.press('x');
    assert.equal((await field.inputValue()).length, limit);
    await field.fill('');
    await counter.waitFor({ state: 'detached' });
    assert.equal(await field.inputValue(), '');
}
async function checkPasskeyChanges() {
    // Age only this temporary account's local session. Don't wait ten minutes in CI.
    function expire() {
        const updated = execFileSync(
            'docker',
            ['compose', 'exec', '-T', 'db', 'psql', '-XAtq', '-U', 'hense', '-v', 'ON_ERROR_STOP=1'],
            {
                encoding: 'utf8',
                input: `UPDATE sessions SET payload=jsonb_set(payload::jsonb,'{data,verified}','"2000-01-01T00:00:00Z"')::text
                    WHERE payload::jsonb->'data'->>'member'=(SELECT revision::text FROM users WHERE email='${email}') RETURNING 1;`,
            },
        );
        assert.equal(updated.trim(), '1');
    }
    const request = (action, data = {}) =>
        p.evaluate(
            async ({ action, data }) => {
                const csrf = JSON.parse(document.querySelector('[data-page]').textContent).props.csrf;
                const response = await fetch('/auth/' + action, {
                    method: 'POST',
                    headers: { 'X-CSRF-TOKEN': csrf, 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify(data),
                });
                return { status: response.status, data: await response.json() };
            },
            { action, data },
        );

    await click('My profile');
    await click('Edit profile');
    await p.getByText('Manage passkeys').click();
    await p.getByText('Passkey 1', { exact: false }).first().waitFor();
    await input('Display name', 'Unsaved name');
    assert.ok((await request('additional')).data.publicKey);
    // The same authenticator already has the account's passkey, as with a synced phone.
    await click('Add a passkey');
    await p.getByText(/A Hense passkey is already saved here/).waitFor();
    assert.equal((await request('keys')).data.length, 1);

    await p.evaluate(() => {
        const credentials = navigator.credentials;
        credentials.create = async () => {
            delete credentials.create;
            throw new DOMException('Cancelled', 'NotAllowedError');
        };
    });
    await click('Add a passkey');
    await p.getByText(/Couldn’t save a new passkey/).waitFor();
    assert.equal((await request('keys')).data.length, 1);
    expire();
    const options = (await request('additional')).data.reverify.publicKey;
    assert.equal(options.userVerification, 'required');
    assert.equal(options.allowCredentials.length, 1);
    assert.equal((await request('reverify', { credential: {} })).status, 422);
    assert.ok((await request('additional')).data.reverify);

    await p.evaluate(() => {
        const credentials = navigator.credentials;
        credentials.get = async () => {
            delete credentials.get;
            throw new DOMException('Cancelled', 'NotAllowedError');
        };
    });
    await click('Add a passkey');
    await p.getByText(/Verification didn’t finish/).waitFor();
    assert.equal((await request('keys')).data.length, 1);

    // Authenticate with the first device, then select another for creation.
    let verified = 0;
    p.on('response', (r) => {
        if (r.url().endsWith('/auth/reverify') && r.ok()) verified++;
    });
    await p.route(
        '**/auth/reverify',
        async (route) => {
            await c.send('WebAuthn.removeVirtualAuthenticator', first);
            await add();
            await route.continue();
        },
        { times: 1 },
    );
    await click('Add a passkey');
    await p.getByText('Passkey 2', { exact: false }).waitFor();
    assert.equal(verified, 1);
    assert.ok((await request('additional')).data.publicKey);
    expire();
    p.once('dialog', (d) => d.accept());
    await p.getByText('Remove key').first().click();
    await p.getByText('Remove key').first().waitFor({ state: 'detached' });
    assert.equal(verified, 2);
    const keys = (await request('keys')).data;
    assert.equal(keys.length, 1);
    assert.equal((await request('remove', { key: keys[0].id })).status, 422);
    assert.equal(await p.getByLabel('Display name').inputValue(), 'Unsaved name');
    await click('Sign out');
    await click('Sign in');
    await click('Sign in with a passkey');
    await p
        .locator('.rail')
        .getByText('@' + handle)
        .waitFor();
    console.log('Inline verification, cancellation, add, remove, last-key protection and sign-in passed');
}
async function verify() {
    for (const [path, title] of [
        ['terms', 'Terms of Use'],
        ['privacy', 'Privacy Policy'],
    ]) {
        const link = p.locator('dialog[open] a[href="/' + path + '"]');
        assert.equal(await link.getAttribute('target'), '_blank');
        const res = await p.request.get('http://localhost:8097/' + path);
        assert.equal(res.status(), 200);
        const html = await res.text();
        assert.ok(html.includes('<h1>' + title + '</h1>'));
        assert.match(html, /<time datetime="\d{4}-\d{2}-\d{2}">/i);
        assert.ok(html.includes('id="contact"') && html.includes('href="mailto:'));
        assert.ok(html.includes(path === 'privacy' ? 'href="/terms"' : 'href="/privacy"'));
        assert.ok(html.includes('up to four messages'));
        if (path === 'privacy') {
            const [sharing, retention] = html.split('<h2>How long do we keep information?</h2>');
            assert.ok(sharing.includes('The preview stays public'));
            assert.ok(!sharing.includes('30 minutes'));
            assert.ok(retention.split('<h2>')[0].includes('Draft previews expire after 30 minutes'));
            assert.ok(retention.includes('Your rights'));
        } else {
            assert.ok(html.includes('Community rules'));
        }
    }
    await input('Email address', email);
    await click('Send code');
    await p.getByText('Open local inbox', { exact: false }).waitFor();
    const list = await (await fetch('http://localhost:8027/api/v1/messages')).json();
    const id = list.messages.find((m) => m.To[0].Address === email).ID;
    const m = await (await fetch('http://localhost:8027/api/v1/message/' + id)).json();
    assert.ok(m.HTML.includes('hense-mail.png') && m.HTML.includes(m.Text.match(/\d{6}/)[0]));
    await input('Verification code', m.Text.match(/\d{6}/)[0]);
    await click('Verify email');
}
try {
    await p.goto('http://localhost:8097', { waitUntil: 'networkidle' });
    await p.locator('article .permalink').first().click();
    await p.waitForURL('**/p/*');
    const original = p.url();
    const box = p.locator('.replyBox').first();
    await checkCounter(box.locator('input'), 1600, 'reply');
    await box.locator('input').fill('Review guest draft');
    await box.locator('button').click();
    await verify();
    await click('Create your passkey');
    await input('Display name', 'QA registration');
    await input('Handle', handle);
    await click('Save profile');
    await p.waitForFunction(
        () =>
            !document.querySelector('dialog[open]') &&
            document.querySelector('.replyBox input')?.value === 'Review guest draft',
    );
    assert.equal(p.url(), original);
    console.log('New account returned to reply with draft intact');
    await click('New post');
    await p.getByText(/Check the full chat for private details.*even if you stop sharing the original/).waitFor();
    const field = p.locator('dialog input[type=url]');
    const link = 'https://cursor.com/s/abc123?view=a%2Bb&lang=en#turn-3';
    await field.fill(link + '?access_%74oken=private');
    await p.getByText(/without private access/).waitFor();
    assert.ok(!(await p.evaluate(() => JSON.stringify(sessionStorage))).includes('access_%74oken'));
    const check = p.waitForRequest('**/write/preview');
    await p.route('**/write/preview', (route) => route.fulfill({ json: { id: randomUUID(), messages: [] } }), {
        times: 1,
    });
    await field.fill(link);
    assert.equal((await check).postDataJSON().url, link);
    await click('More models');
    const choices = p.locator('dialog .modelResults button');
    await choices.first().waitFor();
    for (let i = 0; i < 3; i++) await choices.first().click();
    await p.getByText('3 of 3', { exact: true }).waitFor();
    assert.ok(await choices.first().isDisabled());
    await p.locator('dialog .chip[aria-pressed=true]').first().click();
    assert.ok(await choices.first().isEnabled());
    await click('Change link');
    await field.fill('');
    await checkCounter(p.getByLabel('Description'), 2000, 'post');
    await p.keyboard.press('Escape');
    await checkPasskeyChanges();
    await reviewUI(p, handle);
    await p.goto('http://localhost:8097/u/' + handle, { waitUntil: 'networkidle' });
    await click('Edit profile');
    await click('Delete account');
    await click('Cancel');
    await click('Delete account');
    await p.evaluate(() => {
        const credentials = navigator.credentials;
        credentials.get = async () => {
            delete credentials.get;
            throw new DOMException('Cancelled', 'NotAllowedError');
        };
    });
    await click('Permanently delete account');
    await p.getByText(/Verification didn’t finish/).waitFor();
    const post = (action) =>
        p.evaluate(async (a) => {
            const csrf = JSON.parse(document.querySelector('[data-page]').textContent).props.csrf;
            const r = await fetch('/auth/' + a, {
                method: 'POST',
                headers: { 'X-CSRF-TOKEN': csrf, 'Content-Type': 'application/json', Accept: 'application/json' },
                body: '{}',
            });
            await r.text();
            return r.status;
        }, action);
    assert.equal(await post('keys'), 200);
    assert.equal(await post('reverify'), 422);
    assert.equal(await post('delete-account'), 422);
    const ownDraft = await p.evaluate(() => {
        const key = JSON.parse(document.querySelector('[data-page]').textContent).props.draftKey;
        for (const suffix of [key, 'another-account', '']) {
            sessionStorage.setItem('hense.draft.' + suffix, '{}');
            sessionStorage.setItem('hense.replies.test.' + suffix + '.saved', '{}');
        }
        return key;
    });
    assert.ok(ownDraft);
    await click('Permanently delete account');
    await p.waitForURL('http://localhost:8097/');
    assert.equal((await p.request.get('http://localhost:8097/u/' + handle)).status(), 404);
    assert.equal(await post('keys'), 401);
    const remaining = await p.evaluate(() => Object.keys(sessionStorage));
    for (const suffix of [ownDraft, 'another-account', '']) {
        assert.equal(remaining.includes('hense.draft.' + suffix), suffix !== ownDraft);
        assert.equal(remaining.includes('hense.replies.test.' + suffix + '.saved'), suffix !== ownDraft);
    }
    console.log('Passkey cancellation, challenge isolation and account deletion passed');
} catch (e) {
    console.error(e.stack.slice(0, 550));
    console.log((await p.locator('dialog').allTextContents()).join().slice(-300));
    process.exitCode = 1;
} finally {
    await browser.close();
    const files = execFileSync(
        'docker',
        ['compose', 'exec', '-T', 'db', 'psql', '-XAtq', '-U', 'hense', '-v', 'ON_ERROR_STOP=1'],
        {
            encoding: 'utf8',
            input: `BEGIN;
 CREATE TEMP TABLE test_member AS SELECT identity FROM users WHERE email='${email}';
 DELETE FROM posts WHERE owner IN (SELECT identity FROM test_member);
 DELETE FROM previews WHERE owner IN (SELECT identity FROM test_member);
 DELETE FROM media WHERE owner IN (SELECT identity FROM test_member) RETURNING id::text||'.'||ext;
 DELETE FROM users WHERE identity IN (SELECT identity FROM test_member);
 COMMIT;`,
        },
    );
    for (const f of files.trim().split('\n'))
        if (/^[a-f0-9-]+[.](jpg|mp4|webm)$/.test(f)) unlinkSync('storage/uploads/' + f);
}
