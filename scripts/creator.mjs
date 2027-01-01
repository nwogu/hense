import { testSocial } from './community.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { unlinkSync } from 'node:fs';
const link = 'https://chatgpt.com/share/' + randomUUID() + '?lang=en#step-2';
function fixture(video) {
    const buffer = execFileSync('docker', [
        'compose',
        'exec',
        '-T',
        'web',
        'ffmpeg',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=color=green:size=320x240:duration=1',
        ...(video ? ['-c:v', 'libvpx', '-f', 'webm'] : ['-frames:v', '1', '-c:v', 'png', '-f', 'image2pipe']),
        'pipe:1',
    ]);
    return {
        name: video ? 'sample.webm' : 'avatar.png',
        mimeType: video ? 'video/webm' : 'image/png',
        buffer,
    };
}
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
    if (r.request().method() === 'POST') console.log(r.url(), r.status(), r.ok() ? '' : (await r.text()).slice(0, 125));
});
const stamp = randomUUID().replaceAll('-', '').slice(0, 14),
    handle = 'qatest' + stamp,
    email = handle + '@example.test';
const click = (name) => p.getByRole('button', { name, exact: true }).click();
const input = (name, value) => p.getByLabel(name, { exact: true }).fill(value);
async function verify() {
    await input('Email address', email);
    await click('Send code');
    await p.getByText('Open local inbox', { exact: false }).waitFor();
    const list = await (await fetch('http://localhost:8027/api/v1/messages')).json();
    const id = list.messages.find((m) => m.To[0].Address === email).ID;
    const m = await (await fetch('http://localhost:8027/api/v1/message/' + id)).json();
    await input('Verification code', m.Text.match(/\d{6}/)[0]);
    await click('Verify email');
}
try {
    await p.goto('http://localhost:8097', { waitUntil: 'networkidle' });
    console.log(handle);
    await click('Join Hense');
    await verify();
    await click('Create your passkey');
    await input('Display name', 'QA account');
    await input('Handle', handle);
    await input('Bio', 'Local test');
    await p.locator('dialog input[type=file]').setInputFiles(fixture(false));
    await p.getByText('Remove', { exact: true }).waitFor();
    await click('Save profile');
    await click('Edit profile');
    await click('Sign out');
    await click('Sign in');
    await click('Sign in with a passkey');
    await p
        .locator('.rail')
        .getByText('@' + handle)
        .waitFor();
    console.log('PASSKEY OK');
    await click('My profile');
    await click('Edit profile');
    await p.getByText('Manage passkeys').click();
    await p.getByText('Passkey 1', { exact: false }).first().waitFor();
    await c.send('WebAuthn.removeVirtualAuthenticator', first);
    await add();
    p.once('dialog', (d) => d.accept('Work laptop'));
    await click('Rename');
    await p.getByText('Work laptop', { exact: false }).first().waitFor();
    await click('Add a passkey');
    await p.getByText('Passkey 2', { exact: false }).waitFor();
    p.once('dialog', (d) => d.accept());
    await p.getByText('Remove key').first().click();
    await p.getByText('Remove key').first().waitFor({ state: 'detached' });
    await click('Sign out');
    await click('Sign in');
    await click('Sign in with a passkey');
    await p
        .locator('.rail')
        .getByText('@' + handle)
        .waitFor();
    console.log('BACKUP KEY OK');
    await testSocial(p, browser);
    await click('New post');
    await input('Description', 'Local video test');
    let checks = 0;
    p.on('request', (r) => {
        if (r.url().endsWith('/write/preview')) checks++;
    });
    await p.locator('input[type=url]').fill(link);
    const model = 'GPT-5';
    await click(model);
    await click('More models');
    await input('Search models', 'sonnet 4.6');
    await click('Claude Sonnet 4.6');
    await input('Search models', 'nothing-matches-test');
    await p.getByText('No other models match.').waitFor();
    await click('Done');
    assert.equal(
        await p.getByRole('button', { name: 'Claude Sonnet 4.6', exact: true }).getAttribute('aria-pressed'),
        'true',
    );

    await p.locator('dialog input[type=file]').setInputFiles(fixture(true));
    await p.locator('dialog video').waitFor();

    await p.keyboard.press('Escape');
    await p.evaluate(() => {
        const key = Object.keys(sessionStorage).find((k) => k.startsWith('hense.draft.'));
        const saved = JSON.parse(sessionStorage.getItem(key));
        if ('preview' in saved) throw Error('Chat stored in draft');
    });
    await p.reload({ waitUntil: 'networkidle' });
    await click('New post');
    await p.locator('dialog video').waitFor();
    assert.equal(await p.getByLabel('Description').inputValue(), 'Local video test');
    assert.equal(await p.getByRole('button', { name: model, exact: true }).getAttribute('aria-pressed'), 'true');
    await p.waitForFunction(() => !document.querySelector('dialog button[aria-label=Publish]')?.disabled, undefined, {
        timeout: 45000,
    });
    assert.equal(checks, 0);
    await click('Publish');
    await p.waitForURL('**/p/*', { timeout: 45000 });
    await p.locator('article video').waitFor();
    await p.locator('article').getByText('Claude Sonnet 4.6', { exact: true }).waitFor();
    console.log('CATALOG TAG PUBLISHED');
    await p.locator('article video').evaluate((el) => el.play());
    const publicView = await browser.newPage();
    await publicView.goto(p.url(), { waitUntil: 'networkidle' });
    const publicCard = publicView.locator('a.chat');
    await publicCard.getByText('Open chat').waitFor();
    await publicView.context().route('https://chatgpt.com/**', (r) => r.fulfill({ body: 'Synthetic destination' }));
    const popup = publicView.waitForEvent('popup');
    await publicCard.click();
    const guestChat = await popup;
    await guestChat.waitForURL(link);
    await guestChat.close();
    assert.equal(publicView.url(), p.url());
    assert.ok(!(await publicView.content()).includes(link));
    const redirect = await p.request.get(await p.locator('a.chat').evaluate((el) => el.href), { maxRedirects: 0 });
    assert.equal(redirect.headers().location, link);
    assert.ok(!(await publicView.content()).includes(email));
    assert.equal(await publicView.getByText('Delete', { exact: true }).count(), 0);
    console.log('VIDEO POST OK');
    const permanent = p.url();
    await click('My profile');
    await click('Edit profile');
    await click('Sign out');
    await p.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
    await p.goto(permanent, { waitUntil: 'networkidle' });
    const access = (value) =>
        execFileSync('docker', [
            'compose',
            'exec',
            '-T',
            'db',
            'psql',
            '-U',
            'hense',
            '-v',
            'ON_ERROR_STOP=1',
            '-c',
            'UPDATE chat_access SET allow_guests=' + value,
        ]);
    access(false);
    try {
        await p.reload({ waitUntil: 'networkidle' });
        await p.locator('button.chat').click();
        await click('Sign in with a passkey');
        const resume = p.locator('.socialError a');
        await resume.waitFor();
        assert.ok(await resume.evaluate((el) => document.activeElement === el));
        assert.equal(await resume.getAttribute('href'), '/original/' + permanent.split('/').pop());
        await p.context().route('https://chatgpt.com/**', (r) => r.fulfill({ body: 'Synthetic destination' }));
        const tab = p.context().waitForEvent('page');
        await resume.click();
        const dest = await tab;
        await dest.waitForURL(link);
        assert.equal(p.url(), permanent);
        await dest.close();
    } finally {
        access(true);
    }
    console.log('Guest resumed the correct chat in a new tab');
    await click('My profile');
    await click('Edit profile');
    await input('Handle', handle + 'x');
    await click('Save profile');
    await p.waitForURL('**/u/' + handle + 'x');
    await p.goto(permanent, { waitUntil: 'networkidle' });
    assert.equal(await p.locator('article .identity').getAttribute('href'), '/u/' + handle + 'x');
    await click('Post options');
    await click('Delete');
    await click('Delete post');
    await p.waitForURL('http://localhost:8097/');
    await click('My profile');
    await click('Edit profile');
    await click('Sign out');
    await click('Sign in');
    await click('Lost your passkey?');
    await verify();
    await click('Replace your passkey');
    await p
        .locator('.rail')
        .getByText('@' + handle + 'x')
        .waitFor();
    console.log('RECOVERY OK');
} catch (e) {
    console.error(e.message.slice(0, 300));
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
 DELETE FROM sources WHERE url='${link.split('?')[0]}';

 DELETE FROM media WHERE owner IN (SELECT identity FROM test_member) RETURNING id::text||'.'||ext;
 DELETE FROM users WHERE identity IN (SELECT identity FROM test_member);
 COMMIT;`,
        },
    );
    for (const f of files.trim().split('\n'))
        if (/^[a-f0-9-]+[.](jpg|mp4|webm)$/.test(f)) unlinkSync('storage/uploads/' + f);
}
