import test from 'node:test';
import assert from 'node:assert/strict';
import { parseClaude, inspectClaude } from './claude.mjs';

const prompt = { sender: 'human', content: [{ type: 'text', text: 'Question' }] };
const answer = {
    sender: 'assistant',
    content: [
        { type: 'thinking', text: 'hidden' },
        { type: 'text', text: 'One' },
        { type: 'tool_result', text: 'internal' },
        { type: 'text', text: 'Two' },
    ],
};
const share = { uuid: 'abc', is_public: true, chat_messages: [prompt, answer], creator: { email: 'hidden' } };
test('only public text and attachment flags survive, up to four turns', () => {
    const data = {
        ...share,
        chat_messages: [
            prompt,
            answer,
            { sender: 'human', files: [{ name: 'hidden' }] },
            { sender: 'assistant', text: 'x'.repeat(5000) },
            prompt,
        ],
    };
    assert.deepEqual(parseClaude(data, 'abc', true), [
        { role: 'user', text: 'Question', attachment: false },
        { role: 'assistant', text: 'One\n\nTwo', attachment: false },
        { role: 'user', text: '', attachment: true },
        { role: 'assistant', text: 'x'.repeat(4000) + '…', attachment: false },
    ]);
    assert.equal(parseClaude(data, 'abc', false), true);
});
test('a confirmed public exchange with no shareable answer supports a compact card', () => {
    const data = { ...share, chat_messages: [prompt, { sender: 'assistant', content: [{ type: 'tool_result' }] }] };
    assert.deepEqual(parseClaude(data, 'abc', true), []);
    assert.equal(parseClaude(data, 'abc', false), true);
});
test('unverified snapshots cannot be previewed or published', () => {
    for (const patch of [
        { uuid: 'different' },

        { is_public: 'true' },
        { is_public: undefined },
        { chat_messages: [] },
        { chat_messages: [prompt] },
        { chat_messages: [answer, prompt] },
    ]) {
        for (const read of [true, false]) assert.throws(() => parseClaude({ ...share, ...patch }, 'abc', read));
    }
});
test('Claude distinguishes verification pages from missing public links', async () => {
    const url = 'https://claude.ai/share/abc';
    function page(status, contentType, outer = status) {
        const frame = {};
        const response = {
            ok: () => status === 200,
            status: () => status,
            headers: () => ({ 'content-type': contentType }),
            json: async () => share,
        };
        return {
            goto: async () => ({ status: () => outer, ok: () => outer === 200 }),
            url: () => url,
            mainFrame: () => frame,
            waitForResponse: async (match) => {
                const request = { frame: () => frame, method: () => 'GET', isNavigationRequest: () => false };
                const matches = (link) => match({ request: () => request, url: () => link });
                assert.equal(matches('https://claude.ai/api/chat_snapshots/other'), false);
                assert.equal(matches('https://example.org/api/chat_snapshots/abc'), false);
                assert.equal(matches('https://claude.ai/api/chat_snapshots/abc?rendering_mode=messages'), true);
                return response;
            },
        };
    }
    assert.equal(parseClaude({ ...share, is_public: false }, 'abc', false), false);
    for (const status of [404, 410])
        assert.equal(await inspectClaude(page(status, 'application/json', 200), url, false), false);
    for (const status of [403, 429, 500, 200])
        await assert.rejects(inspectClaude(page(status, 'text/html'), url, true));
    for (const status of [404, 410]) assert.equal(await inspectClaude(page(status, 'text/html'), url, false), false);
    assert.equal(await inspectClaude(page(200, 'application/json; charset=utf-8'), url, false), true);
});
