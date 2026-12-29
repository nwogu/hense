import registry from '../../reader/providers.json';
import privateParams from '../../reader/private-params.txt?raw';

const privateParam = new RegExp(privateParams.trim(), 'i');
export function identify(link: string) {
    const source = link.split(/[?#]/)[0].replace(/\/$/, '');
    return registry.find((p) => new RegExp('^https://' + p.pattern + '$').test(source));
}
export function linkIssue(link: string) {
    if (/[\s\p{Cc}]/u.test(link)) return 'Check the link and try again.';
    if (new TextEncoder().encode(link).length > 4096) return 'This link is too long.';
    try {
        const suffix = link.slice(link.split(/[?#]/)[0].length);
        if (privateParam.test(decodeURIComponent(suffix.replace(/\+/g, ' '))))
            return 'Use a public share link without private access or redirect parameters.';
    } catch {
        return 'Check the link and try again.';
    }
    if (identify(link)) return '';
    if (link.startsWith('https://cursor.com/')) return 'Choose Public in Cursor and paste the cursor.com/s/ link.';
    if (link.startsWith('https://claude.ai/')) return 'Choose Share in Claude and paste the public snapshot link.';
    if (/^https:\/\/(opencode.ai|opncd.ai|t3.codes)\//.test(link))
        return "This tool needs a public, read-only chat link. Live sessions can't be posted.";
    return 'Use a public AI conversation link. App links and invitations can’t be posted.';
}
export function Tool({ name }: { name: string }) {
    const provider = registry.find((p) => p.name === name);
    return (
        <>
            {provider?.icon && (
                <img
                    className="icon"
                    alt=""
                    src={'/' + provider.icon + '.svg'}
                    style={['openai', 'v0', 'grok'].includes(provider.icon) ? { filter: 'invert(1)' } : undefined}
                />
            )}
            {name || 'Conversation'}
        </>
    );
}
const defaults: Record<string, string[]> = {
    ChatGPT: ['GPT-'],
    Claude: ['Claude'],
    Gemini: ['Gemini'],
    Grok: ['Grok'],
    Codex: ['GPT-5 Codex', 'GPT-5.2 Codex', 'GPT-5.3 Codex'],
    Perplexity: ['Sonar'],
    Cursor: ['Composer', 'Claude Sonnet', 'GPT-5.2'],
    v0: ['v0'],
    Lovable: ['Gemini', 'Claude Sonnet'],
    Replit: ['Claude Sonnet', 'GPT-5.2'],
    Bolt: ['Claude Sonnet', 'Claude Opus'],
};
export function suggested(models: string[], link: string) {
    const tool = identify(link)?.name || '';
    const prefixes = defaults[tool] || [];
    const matches = models.filter((m) => prefixes.some((prefix) => m.startsWith(prefix)));
    const pinned: Record<string, string[]> = {
        ChatGPT: ['GPT-5', 'GPT-4o'],
        Gemini: ['Gemini 3 Pro', 'Gemini 3 Flash'],
        Cursor: ['Composer'],
    };
    const familyHeads = prefixes
        .map((prefix) => models.find((m) => m.startsWith(prefix)))
        .filter((m): m is string => !!m);
    return [...new Set([...(pinned[tool] || []).filter((m) => models.includes(m)), ...familyHeads, ...matches])];
}
