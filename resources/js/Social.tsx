import { CharacterCounter, replyLimit } from './CharacterCounter';
import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react';
import { Link, usePage, router, useRemember } from '@inertiajs/react';
import { Avatar, type Profile } from './Actions';
import type { Post } from './pages/Feed';
import { Icon } from './Icon';

type Person = Profile & { following?: boolean };
type Reply = Person & { id: string; parent: string; body: string; date: string };
type SocialState = {
    member: string;
    join: () => void;
    login: () => void;
    request: (action: string, body: unknown) => Promise<any>;
    follows: Record<string, boolean>;
    follow: (handle: string, target: string, on: boolean) => void;
    busy: Record<string, boolean>;
    error: (msg: string) => void;
};
function focusContinuation(link: HTMLAnchorElement | null) {
    link?.focus();
}
const Social = createContext<SocialState>(null!);
export function Community({
    children,
    join,
    login,
    member,
}: {
    children: ReactNode;
    join: () => void;
    login: () => void;
    member: string;
}) {
    const { csrf, path } = usePage().props;
    const [follows, set] = useState<Record<string, boolean>>({}),
        [busy, lock] = useState<Record<string, boolean>>({}),
        [notice, error] = useState('');
    async function request(action: string, body: unknown) {
        const r = await fetch('/write/' + action, {
            method: 'POST',
            headers: { 'X-CSRF-TOKEN': String(csrf), 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(body),
        });
        const data = await r.json().catch(() => null);
        if (!r.ok || !data) throw Error(data?.error || "Couldn't save. Please try again.");
        return data;
    }
    async function follow(handle: string, target: string, on: boolean) {
        if (!member) {
            sessionStorage.setItem('hense.intent', JSON.stringify({ action: 'follow', handle, target }));
            return join();
        }
        if (busy[handle]) return;
        lock((prev) => ({ ...prev, [handle]: true }));
        set((prev) => ({ ...prev, [handle]: on }));
        try {
            await request('follow', { handle, target, enabled: on });
            if (!on && path === '/following') router.get('/following', {}, { preserveScroll: true });
        } catch (e) {
            set((prev) => ({ ...prev, [handle]: !on }));
            error((e as Error).message);
        } finally {
            lock((prev) => ({ ...prev, [handle]: false }));
        }
    }
    const [intent, resume] = useState<{ action: string; id?: string; handle?: string }>();
    useEffect(() => {
        if (!member) return;
        const value = sessionStorage.getItem('hense.intent');
        if (!value) return;
        sessionStorage.removeItem('hense.intent');
        const pending = JSON.parse(value);
        if (pending.action === 'following') router.get('/following');
        else if (
            pending.action === 'like' ||
            pending.action === 'follow' ||
            (pending.action === 'chat' && /^[a-f0-9-]{36}$/.test(pending.id))
        )
            resume(pending);
    }, [member]);
    return (
        <Social.Provider value={{ follows, follow, member, join, login, request, busy, error }}>
            {children}
            {intent && (
                <div className="socialError row">
                    {intent.action === 'chat' ? (
                        <a
                            className="accent"
                            ref={focusContinuation}
                            href={'/original/' + intent.id}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => resume(undefined)}
                        >
                            Open chat ↗
                        </a>
                    ) : (
                        <button
                            className="accent"
                            onClick={async () => {
                                try {
                                    await request(intent.action, { ...intent, enabled: true });
                                    location.reload();
                                } catch (e) {
                                    error((e as Error).message);
                                }
                                resume(undefined);
                            }}
                        >
                            {intent.action === 'like' ? 'Like this post' : 'Follow @' + intent.handle}
                        </button>
                    )}
                    <button aria-label="Cancel" onClick={() => resume(undefined)}>
                        <Icon name="x" />
                    </button>
                </div>
            )}
            {notice && (
                <button role="alert" className="socialError" onClick={() => error('')}>
                    {notice}
                    <Icon name="x" />
                </button>
            )}
        </Social.Provider>
    );
}
export function SignInToRead({ id, children }: { id: string; children: ReactNode }) {
    const { login } = useContext(Social);
    return (
        <button
            className="chat"
            onClick={(e) => {
                e.currentTarget.focus({ preventScroll: true });
                sessionStorage.setItem('hense.intent', JSON.stringify({ action: 'chat', id }));
                login();
            }}
        >
            {children}
        </button>
    );
}
export function Follow({ user }: { user: Person }) {
    const { member, follows, follow, busy } = useContext(Social);
    const h = user.handle;
    if (h === member || h === 'local' || !user.publicId) return null;
    const on = follows[h] ?? user.following ?? false;
    return (
        <button
            className="soft mini"
            aria-pressed={on}
            disabled={busy[h]}
            onClick={() => follow(h, user.publicId!, !on)}
        >
            {on ? 'Following' : 'Follow'}
        </button>
    );
}
export function Identity({ post }: { post: Person }) {
    const wrap = useRef<HTMLDivElement>(null),
        timer = useRef<number>(0);
    const [open, toggle] = useState(false),
        [above, flip] = useState(false);
    const path = '/u/' + post.handle;
    function reveal(delay = 0) {
        clearTimeout(timer.current);
        flip(
            (wrap.current?.getBoundingClientRect().bottom || 0) > innerHeight - 315 &&
                (wrap.current?.getBoundingClientRect().top || 0) > 300,
        );
        timer.current = window.setTimeout(() => toggle(true), delay);
    }
    function hide() {
        clearTimeout(timer.current);
        toggle(false);
    }
    useEffect(() => {
        function dismiss(e: Event) {
            if (!wrap.current?.contains(e.target as Node)) hide();
        }
        function key(e: KeyboardEvent) {
            if (e.key === 'Escape') hide();
        }
        if (open) {
            document.addEventListener('pointerdown', dismiss);
            document.addEventListener('focusin', dismiss);
            document.addEventListener('keydown', key);
        }
        return () => {
            clearTimeout(timer.current);
            document.removeEventListener('pointerdown', dismiss);
            document.removeEventListener('focusin', dismiss);
            document.removeEventListener('keydown', key);
        };
    }, [open]);
    return (
        <div
            ref={wrap}
            className="person"
            onMouseEnter={() => {
                if (matchMedia('(hover:hover)').matches) reveal(230);
            }}
            onMouseLeave={() => {
                clearTimeout(timer.current);
                timer.current = window.setTimeout(hide, 180);
            }}
        >
            <Link
                className="row identity userLink author"
                href={path}
                onFocus={(e) => {
                    if (e.currentTarget.matches(':focus-visible')) reveal();
                }}
                onClick={(e) => {
                    if (matchMedia('(hover:none),(max-width:700px)').matches) {
                        e.preventDefault();
                        reveal();
                    }
                }}
            >
                <Avatar user={post} />
                <b>{post.name || '@' + post.handle}</b>
                {post.name && <small>@{post.handle}</small>}
            </Link>
            {open && (
                <section aria-label="Profile preview" className={'profileBubble' + (above ? ' above' : '')}>
                    <div className="between">
                        <Avatar user={post} />
                        <Follow user={post} />
                    </div>
                    <div>
                        <b>{post.name}</b>
                        <small>@{post.handle}</small>
                    </div>
                    {post.bio && <p>{post.bio}</p>}
                    <Link className="accent" href={path}>
                        View profile
                    </Link>
                </section>
            )}
        </div>
    );
}
export function Like({ post }: { post: Post }) {
    const { request, join, member, error } = useContext(Social);
    const [liked, set] = useState(post.liked),
        [count, total] = useState(post.likes),
        [busy, lock] = useState(false);
    async function toggle() {
        if (!member) {
            sessionStorage.setItem('hense.intent', JSON.stringify({ action: 'like', id: post.id }));
            return join();
        }
        lock(true);
        set(!liked);
        total(count + (liked ? -1 : 1));
        try {
            total((await request('like', { id: post.id, enabled: !liked })).likes);
            if (liked && location.pathname === '/likes') router.get('/likes', {}, { preserveScroll: true });
        } catch (e) {
            total(count);
            set(liked);
            error((e as Error).message);
        } finally {
            lock(false);
        }
    }
    return (
        <button
            aria-pressed={liked}
            className={liked ? 'liked' : ''}
            disabled={busy}
            aria-label={liked ? 'Unlike' : 'Like'}
            onClick={toggle}
        >
            <Icon name="heart" />
            {count}
        </button>
    );
}

type Draft = { text: string; id: string };
export function Discussion({ post, close, total }: { post: Post; close?: () => void; total: (n: number) => void }) {
    const { join, request, member } = useContext(Social);
    const { draftKey } = usePage().props;
    const key = 'hense.replies.' + post.id + '.' + draftKey;
    const [items, set] = useState<Reply[]>([]),
        [loading, load] = useState(true),
        [error, warn] = useState(''),
        [busy, lock] = useState(false);
    const [active, select] = useState(''),
        [target, address] = useState(''),
        [hidden, remember] = useRemember<string[]>([], 'folded.' + post.id);
    const folded = new Set(hidden);
    const fold = (values: Set<string>) => remember([...values]);
    const [drafts, change] = useState<Record<string, Draft>>({});
    function save(values: Record<string, Draft>, parent: string) {
        change(values);
        address(parent);
        if (Object.keys(values).length) sessionStorage.setItem(key, JSON.stringify({ values, parent }));
        else sessionStorage.removeItem(key);
    }
    const [offset, page] = useRemember(0, 'loaded.' + post.id),
        [size, setSize] = useState(post.replies);
    const [other, keep] = useState<Record<string, Draft>>({});
    const conflictKey = key + '.saved';
    function preserve(values: Record<string, Draft>) {
        keep(values);
        if (Object.keys(values).length) sessionStorage.setItem(conflictKey, JSON.stringify(values));
        else sessionStorage.removeItem(conflictKey);
    }
    const sequence = useRef(0);
    const sent = useRef('');
    async function refresh(start = 0, focus = '', restore = false) {
        const version = ++sequence.current;
        const items: Reply[] = [];
        let next = start,
            size = 0;
        do {
            const params = new URLSearchParams({ offset: String(next), focus: next === start ? focus : '' });
            const response = await fetch('/replies/' + post.id + '?' + params);
            if (!response.ok) throw Error('Unable to load replies.');
            const data = await response.json();
            if (version !== sequence.current) return;
            items.push(...data.items);
            size = data.total;
            next += 40;
        } while (restore && next < offset && next < size);
        set((prev) =>
            Array.from(
                new Map<string, Reply>([...(start || focus ? prev : []), ...items].map((c) => [c.id, c])).values(),
            ),
        );
        total(size);
        setSize(size);
        page((prev) => (focus ? Math.max(prev, next) : next));
        load(false);
        if (focus) jump(focus);
        sent.current = '';
    }
    useEffect(() => {
        const guestKey = 'hense.replies.' + post.id + '.';
        const mine = JSON.parse(sessionStorage.getItem(key) || '{}');
        const guest = member ? JSON.parse(sessionStorage.getItem(guestKey) || '{}') : {};
        const saved = JSON.parse(sessionStorage.getItem(conflictKey) || '{}');
        for (const id in guest.values)
            if (mine.values?.[id] && mine.values[id].id !== guest.values[id].id) saved[id] = mine.values[id];
        preserve(saved);
        const parent = guest.parent ?? mine.parent ?? '';
        save({ ...mine.values, ...guest.values }, parent);
        if (member) sessionStorage.removeItem(guestKey);
        const focus = location.hash.match(/^#reply-([a-f0-9-]{36})$/)?.[1] || parent;
        refresh(0, focus, true).catch(() => warn('Unable to load replies.'));
    }, []);
    const kids = new Map<string, Reply[]>(),
        byId = new Map(items.map((c) => [c.id, c]));
    for (const c of items) {
        if (!kids.has(c.parent)) kids.set(c.parent, []);
        kids.get(c.parent)!.push(c);
    }
    const counts = new Map<string, number>();
    for (const c of [...items].reverse())
        counts.set(c.parent, (counts.get(c.parent) || 0) + 1 + (counts.get(c.id) || 0));
    function jump(id: string) {
        select(id);
        requestAnimationFrame(() => document.getElementById('reply-' + id)?.scrollIntoView({ block: 'center' }));
    }
    async function send(parent: string) {
        const d = drafts[parent];
        if (!d?.text.trim() || busy) return;
        if (!member) {
            sessionStorage.setItem('hense.resume', post.id);
            return join();
        }
        lock(true);
        warn('');
        try {
            await request('reply', { id: post.id, reply: d.id, parent, body: d.text });

            const next = { ...drafts };
            delete next[parent];
            const previous = { ...other };
            if (previous[parent]) {
                next[parent] = previous[parent];
                delete previous[parent];
                preserve(previous);
            }
            save(next, next[parent] ? parent : '');
            folded.delete(parent);
            fold(folded);
            sent.current = d.id;
            await refresh(0, d.id).catch(() => warn('Reply sent. Couldn’t refresh the thread.'));
        } catch (e) {
            warn((e as Error).message);
        } finally {
            lock(false);
        }
    }
    function box(c?: Reply) {
        const id = c?.id || '',
            hint = c ? 'Reply to @' + c.handle + '…' : 'Write a reply…';
        return (
            <>
                {other[id] && (
                    <button
                        className="accent"
                        onClick={() => {
                            const value = other[id];
                            preserve({ ...other, [id]: drafts[id] });
                            save({ ...drafts, [id]: value }, id);
                        }}
                    >
                        Switch saved draft
                    </button>
                )}
                <form
                    className="replyBox row"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void send(id);
                    }}
                >
                    <input
                        aria-label={hint}
                        placeholder={hint}
                        autoFocus={!!c}
                        maxLength={replyLimit}
                        disabled={busy}
                        value={drafts[id]?.text || ''}
                        onChange={(e) => {
                            const next = { ...drafts };
                            if (!e.target.value && other[id]) {
                                next[id] = other[id];
                                const prev = { ...other };
                                delete prev[id];
                                preserve(prev);
                            } else if (e.target.value) next[id] = { id: crypto.randomUUID(), text: e.target.value };
                            else delete next[id];
                            save(next, target);
                        }}
                    />
                    <CharacterCounter value={drafts[id]?.text || ''} limit={replyLimit} />
                    <button aria-label="Send reply" className="round" disabled={busy || !drafts[id]?.text.trim()}>
                        <Icon name="send" />
                    </button>
                </form>
            </>
        );
    }
    function branch(c: Reply, depth: number): ReactNode {
        const n = counts.get(c.id) || 0,
            show = n > 0 && !folded.has(c.id),
            writing = target === c.id;
        return (
            <div key={c.id} className={'branch' + (depth >= 2 ? ' tight' : '')}>
                <div
                    id={'reply-' + c.id}
                    className={[
                        'response',
                        show ? 'hasKids' : '',
                        writing ? 'selected' : '',
                        active === c.id ? 'lit' : byId.get(active)?.parent === c.id ? 'related' : '',
                    ].join(' ')}
                    onMouseEnter={() => select(c.id)}
                    onFocus={() => select(c.id)}
                    onClick={() => select(c.id)}
                >
                    <div className="row">
                        <Identity post={c} />
                        <small>· {c.date}</small>
                    </div>
                    <div className="replyText">
                        {depth > 1 && (
                            <button
                                className="parentName"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    jump(c.parent);
                                }}
                            >
                                Replying to @{byId.get(c.parent)?.handle}
                            </button>
                        )}
                        <p>{c.body}</p>
                        <div className="replyLinks">
                            <button onClick={() => save(drafts, writing ? '' : c.id)}>
                                {writing ? 'Cancel' : 'Reply'}
                            </button>
                            {!!n && (
                                <button
                                    className="foldKids"
                                    aria-expanded={show}
                                    onClick={() => {
                                        const s = new Set(folded);
                                        if (show) s.add(c.id);
                                        else s.delete(c.id);
                                        fold(s);
                                    }}
                                >
                                    <Icon name="chevron-down" />
                                    {show ? 'Hide' : 'Show'} {n} {n === 1 ? 'reply' : 'replies'}
                                </button>
                            )}
                        </div>
                        {writing && box(c)}
                    </div>
                </div>
                {show && <div className="children">{kids.get(c.id)?.map((child) => branch(child, depth + 1))}</div>}
            </div>
        );
    }
    const roots = kids.get('') || [],
        nested = roots.filter((c) => kids.has(c.id)),
        any = nested.some((c) => !folded.has(c.id));
    return (
        <section data-loading={loading && !error} className="discussion" onMouseLeave={() => select('')}>
            <div className="between">
                <h2>Replies{size ? ' · ' + size : ''}</h2>
                {!!nested.length && (
                    <button className="muted mini" onClick={() => fold(any ? new Set(kids.keys()) : new Set())}>
                        {any ? 'Hide threads' : 'Show threads'}
                    </button>
                )}
            </div>
            {box()}
            {error && (
                <div role="alert" className="notice">
                    {error}{' '}
                    <button
                        className="accent"
                        onClick={() =>
                            refresh(0, sent.current)
                                .then(() => warn(''))
                                .catch(() => warn('Unable to load replies.'))
                        }
                    >
                        Reload replies
                    </button>
                </div>
            )}
            {loading ? (
                !error && <small>Loading replies…</small>
            ) : roots.length ? (
                roots.map((c) => branch(c, 0))
            ) : (
                <small>Be the first to reply.</small>
            )}
            {offset > 0 && offset < size && (
                <button
                    className="soft full"
                    disabled={busy}
                    onClick={() => refresh(offset).catch(() => warn('Unable to load replies.'))}
                >
                    Load more replies
                </button>
            )}
            {close && (
                <button className="muted full closeDiscussion" onClick={close}>
                    Close replies
                </button>
            )}
        </section>
    );
}

export type Entry = { id: string; post: string; body: string; handle: string };
export function Safety({ handle, id, target }: { target?: string; handle: string; id?: string }) {
    const { member, request, join } = useContext(Social);
    const modal = useRef<HTMLDialogElement>(null);
    const [mode, set] = useState(''),
        [reason, edit] = useState(''),
        [status, info] = useState(''),
        [busy, lock] = useState(false);
    if (member === handle) return null;
    async function submit() {
        lock(true);
        try {
            if (mode === 'block') {
                await request('block', { handle, target, enabled: true });
                location.assign('/blocked');
            } else {
                await request('report', { id, handle, target, body: reason });
                set('done');
                info('Report submitted.');
                edit('');
            }
        } catch (e) {
            info((e as Error).message);
        } finally {
            lock(false);
        }
    }
    const title = id ? 'Post options' : 'Profile options';
    return (
        <>
            <button
                className="push muted"
                aria-label={title}
                onClick={() => {
                    if (!member) return join();
                    info('');
                    set('');
                    modal.current?.showModal();
                }}
            >
                <Icon name="ellipsis" />
            </button>
            <dialog ref={modal} aria-label={title}>
                <div className="stack">
                    <div className="between">
                        <h2>{title}</h2>
                        <button className="round" aria-label="Close" onClick={() => modal.current?.close()}>
                            <Icon name="x" />
                        </button>
                    </div>
                    {!mode && (
                        <>
                            <button className="soft" onClick={() => set('report')}>
                                Report {id ? 'post' : 'account'}
                            </button>
                            {handle !== 'local' && (
                                <button className="soft danger" onClick={() => set('block')}>
                                    Block @{handle}
                                </button>
                            )}
                        </>
                    )}
                    {mode === 'report' && (
                        <textarea
                            placeholder="What happened?"
                            aria-label="Report reason"
                            maxLength={240}
                            value={reason}
                            onChange={(e) => edit(e.target.value)}
                        />
                    )}
                    {mode === 'block' && <p>Hide posts and replies from @{handle} and unfollow this account?</p>}
                    {status && <p role="status">{status}</p>}
                    {mode && mode !== 'done' && (
                        <button
                            className="cta"
                            disabled={busy || (mode === 'report' && !reason.trim())}
                            onClick={submit}
                        >
                            {mode === 'report' ? 'Submit report' : 'Block account'}
                        </button>
                    )}
                </div>
            </dialog>
        </>
    );
}
export function Activity({ items, path }: { items: Entry[]; path: string }) {
    const { request, error } = useContext(Social);
    async function act(item: Entry, enabled = false) {
        if (enabled && !confirm(item.post ? 'Remove this post?' : 'Suspend this account?')) return;
        try {
            await request(path === '/blocked' ? 'block' : 'review', {
                id: item.id,
                target: item.id,
                handle: item.handle,
                enabled,
            });
            router.reload();
        } catch (e) {
            error((e as Error).message);
        }
    }
    return (
        <>
            {!items.length && (
                <div className="empty">
                    {path === '/blocked'
                        ? 'No blocked accounts'
                        : path === '/notifications'
                          ? 'No replies yet'
                          : 'No open reports'}
                </div>
            )}
            {items.map((i) =>
                path === '/notifications' ? (
                    <Link className="section stack" key={i.id} href={'/p/' + i.post + '#reply-' + i.id}>
                        <b>@{i.handle} replied</b>
                        <p>{i.body}</p>
                    </Link>
                ) : (
                    <div className="section stack" key={i.id}>
                        {path === '/blocked' ? (
                            <div className="between">
                                @{i.handle}
                                <button className="soft" onClick={() => act(i)}>
                                    Unblock
                                </button>
                            </div>
                        ) : (
                            <>
                                <Link className="accent" href={i.post ? '/p/' + i.post : '/u/' + i.handle}>
                                    {i.post ? 'View post' : '@' + i.handle}
                                </Link>
                                <p>{i.body}</p>
                                <div className="between">
                                    <button onClick={() => act(i)}>Dismiss</button>
                                    <button className="danger" onClick={() => act(i, true)}>
                                        {i.post ? 'Remove post' : 'Suspend account'}
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                ),
            )}
        </>
    );
}
