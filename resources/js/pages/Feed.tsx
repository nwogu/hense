import { PolicyLinks } from '../PolicyLinks';
import { Tool } from '../Providers';
import { Activity, Safety, type Entry, Community, Follow, Identity, Like, Discussion } from '../Social';
import { Icon } from '../Icon';
import { Conversation } from '../Conversation';
import { Avatar, Tools, type Profile } from '../Actions';
import { Link, router, useRemember, usePage } from '@inertiajs/react';
import { useState, useEffect, useRef } from 'react';

type Message = { role: 'user' | 'assistant'; text: string; attachment: boolean };
export type Post = Profile & {
    demo?: boolean;
    likes: number;
    liked: boolean;
    following: boolean;
    replies: number;
    provider: string;
    media: string;
    video: boolean;
    alt: string;
    owner: boolean;
    models: string[];
    id: string;
    handle: string;
    date: string;
    available: boolean;
    source: string;
    description: string;
    messages: Message[];
};
const tools = ['ChatGPT', 'Claude', 'Codex', 'Gemini', 'Grok', 'Perplexity', 'v0'];
type Props = {
    items?: Entry[];
    people?: Profile[];
    tool?: string;
    profileFollowing: boolean;
    next: string;
    draftKey: string;
    me: Profile | null;
    profile: Profile | null;
    posts: Post[];
    query: string;
    path: string;
};

function exploreUrl(query: string, tool: string) {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (tool) params.set('tool', tool);
    return '/explore' + (params.size ? '?' + params : '');
}
function RepoLink() {
    return (
        <a
            className="repoLink"
            href="https://github.com/nwogu/hense"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open source on GitHub"
            title="Open source on GitHub"
        >
            <span>Open source on GitHub</span>
        </a>
    );
}

function Search({ query, tool }: { query: string; tool?: string }) {
    return (
        <form action="/explore" role="search" className="field row">
            {tool && <input type="hidden" name="tool" value={tool} />}
            <button aria-label="Search">
                <Icon name="search" />
            </button>
            <input type="search" name="q" defaultValue={query} aria-label="Search Hense" placeholder="Search Hense" />
        </form>
    );
}
function Card({ post, detail, remove }: { post: Post; detail: boolean; remove: () => void }) {
    const { me } = usePage<Props>().props;
    const [expanded, expand] = useRemember(detail, 'discussion.' + post.id),
        [count, total] = useState(post.replies);
    const toggle = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (me?.handle && sessionStorage.getItem('hense.resume') === post.id) {
            sessionStorage.removeItem('hense.resume');
            expand(true);
            toggle.current?.scrollIntoView({ block: 'center' });
        }
    }, []);
    function closeReplies() {
        expand(false);
        toggle.current?.scrollIntoView({ block: 'center' });
        toggle.current?.focus({ preventScroll: true });
    }
    const href = '/p/' + post.id;
    const share = useRef<HTMLDialogElement>(null);
    const menu = useRef<HTMLDialogElement>(null);
    const [copied, mark] = useState(false);
    const [manual, fallback] = useState('');
    async function copy() {
        const url = 'https://hense.social' + href;
        try {
            await navigator.clipboard.writeText(url);
            mark(true);
        } catch {
            fallback(url);
        }
    }
    return (
        <>
            <article
                className={detail ? '' : 'clickable'}
                onClick={(e) => {
                    if (
                        detail ||
                        e.defaultPrevented ||
                        window.getSelection()?.toString() ||
                        (e.target as Element).closest('a,button,video,dialog,input,summary,.reading,.person')
                    )
                        return;
                    if (e.ctrlKey || e.metaKey) window.open(href, '_blank', 'noopener');
                    else router.get(href);
                }}
            >
                <div className="row">
                    <Identity post={post} />
                    <small>
                        ·{' '}
                        {detail ? (
                            post.date
                        ) : (
                            <Link className="permalink" aria-label={'Post by @' + post.handle} href={href}>
                                {post.date}
                            </Link>
                        )}
                    </small>
                    {!post.owner && <Safety target={post.publicId} handle={post.handle} id={post.id} />}
                    {post.owner && (
                        <button
                            className="push muted"
                            aria-label="Post options"
                            onClick={() => menu.current?.showModal()}
                        >
                            <Icon name="ellipsis" />
                        </button>
                    )}
                </div>
                {post.description && <p className="postbody">{post.description}</p>}
                {post.media &&
                    (post.video ? (
                        <figure>
                            <video
                                className="thumb"
                                controls
                                playsInline
                                preload="metadata"
                                aria-label={post.alt || 'Video'}
                                src={'/media/' + post.media}
                            />
                            {post.alt && <figcaption>{post.alt}</figcaption>}
                        </figure>
                    ) : (
                        <img className="thumb" alt={post.alt} src={'/media/' + post.media} />
                    ))}
                <Conversation card={!detail} post={post} />
                <div className="actions">
                    <Like post={post} />
                    <button
                        ref={toggle}
                        className="commentsToggle"
                        aria-label="Replies"
                        aria-expanded={expanded}
                        onClick={() => expand(!expanded)}
                    >
                        <Icon name="message-circle" />
                        {count}
                    </button>
                    <button
                        className="push"
                        aria-label="Share"
                        title="Share"
                        onClick={() => {
                            mark(false);
                            fallback('');
                            share.current?.showModal();
                        }}
                    >
                        <Icon name="share" />
                    </button>
                </div>
                {post.owner && (
                    <dialog ref={menu} aria-label="Post options">
                        <div className="stack">
                            <div className="between">
                                <h2>Post options</h2>
                                <button aria-label="Close" className="round" onClick={() => menu.current?.close()}>
                                    <Icon name="x" />
                                </button>
                            </div>
                            <button
                                className="soft danger"
                                onClick={() => {
                                    menu.current?.close();
                                    remove();
                                }}
                            >
                                Delete
                            </button>
                        </div>
                    </dialog>
                )}
                <dialog ref={share} aria-label="Share post">
                    <div className="stack">
                        <div className="between">
                            <h2>Share post</h2>
                            <button className="round" aria-label="Close" onClick={() => share.current?.close()}>
                                <Icon name="x" />
                            </button>
                        </div>
                        <div className="sharecard stack">
                            <div className="between">
                                <img className="hLogo" alt="Hense" src="/Hense-A.svg" />
                                <small>
                                    @{post.handle} · {post.provider}
                                </small>
                            </div>
                            {(post.description || post.messages[0]?.text) && (
                                <p>{post.description || post.messages[0]?.text}</p>
                            )}
                        </div>
                        <a
                            className="soft"
                            target="_blank"
                            rel="noopener noreferrer"
                            href={
                                'https://twitter.com/intent/tweet?url=' +
                                encodeURIComponent('https://hense.social' + href) +
                                '&text=' +
                                encodeURIComponent(
                                    (post.description || 'Shared by @' + post.handle + ' on Hense')
                                        .slice(0, 200)
                                        .toWellFormed(),
                                )
                            }
                        >
                            Share on X
                        </a>
                        {manual ? (
                            <input aria-label="Post URL" value={manual} readOnly onFocus={(e) => e.target.select()} />
                        ) : (
                            <button className="soft" onClick={copy} aria-live="polite">
                                <Icon name={copied ? 'check' : 'link-2'} />
                                {copied ? 'Copied' : 'Copy post link'}
                            </button>
                        )}
                    </div>
                </dialog>
            </article>
            {expanded && <Discussion post={post} total={total} close={detail ? undefined : closeReplies} />}
        </>
    );
}
export default function Feed({
    people = [],
    tool = '',
    items,
    profileFollowing,
    posts,
    query,
    path,
    me,
    profile,
    next,
    draftKey,
}: Props) {
    const [shortcut, focus] = useState('description');
    const [loading, loadingMore] = useState(false);
    const nextPage = new URL(path === '/explore' ? exploreUrl(query, tool || '') : path, 'https://hense.social');
    nextPage.searchParams.set('after', next);
    const nextHref = nextPage.pathname + nextPage.search;
    function more() {
        router.get(
            nextHref,
            {},
            {
                only: ['posts', 'next'],
                preserveState: true,
                preserveScroll: true,
                preserveUrl: true,
                onStart: () => loadingMore(true),
                onFinish: () => loadingMore(false),
            },
        );
    }

    const [modal, open] = useState<'join' | 'login' | 'post' | 'edit' | 'delete' | null>(null);
    const [selected, select] = useState<Post>();
    useEffect(() => {
        const origin = sessionStorage.getItem('hense.resume');
        if (me?.handle && origin && /^[a-f0-9-]{36}$/.test(origin) && !posts.some((p) => p.id === origin)) {
            sessionStorage.removeItem('hense.resume');
            router.get('/p/' + origin);
        } else if (me && !me.handle) open('edit');
        else if (me && sessionStorage.getItem('hense.compose')) {
            focus(sessionStorage.getItem('hense.compose') || 'description');
            sessionStorage.removeItem('hense.compose');
            open('post');
        }
    }, [me?.handle]);
    function create(field = 'description') {
        focus(field);
        if (!me) {
            sessionStorage.setItem('hense.compose', field);
            open('join');
        } else open(me.handle ? 'post' : 'edit');
    }
    function close() {
        sessionStorage.removeItem('hense.compose');
        sessionStorage.removeItem('hense.intent');
        sessionStorage.removeItem('hense.resume');
        open(null);
    }

    const following = path === '/following',
        home = path === '/' || following,
        likes = path === '/likes';
    const explore = path === '/explore',
        detail = path.startsWith('/p/');
    const title =
        path === '/notifications'
            ? 'Notifications'
            : path === '/blocked'
              ? 'Blocked accounts'
              : path === '/moderation'
                ? 'Reports'
                : likes
                  ? 'Likes'
                  : profile
                    ? 'Profile'
                    : detail
                      ? 'Post'
                      : explore
                        ? 'Explore'
                        : 'Home';
    useEffect(() => {
        const top = document.querySelector<HTMLElement>('.top')!;
        const observer = new ResizeObserver(() =>
            document.documentElement.style.setProperty('--bar', top.offsetHeight + 'px'),
        );
        observer.observe(top);
        return () => observer.disconnect();
    }, []);
    return (
        <Community login={() => open('login')} member={me?.handle || ''} join={() => open(me ? 'edit' : 'join')}>
            <div className="shell">
                <div className="rail">
                    <Link className="brand" href="/">
                        <img className="hLogo" alt="Hense" src="/Hense-A.svg" />
                        <img className="hIcon" alt="Hense" src="/Hense-A-icon.svg" />
                    </Link>
                    <nav className="nav">
                        {(['Home', 'Explore'] as const).map((n) => (
                            <button
                                key={n}
                                aria-label={n}
                                className={title === n ? 'active' : ''}
                                onClick={() => router.get(n === 'Home' ? '/' : '/explore')}
                            >
                                <Icon name={n === 'Home' ? 'house' : 'compass'} />
                                <span>{n}</span>
                            </button>
                        ))}
                        {me?.handle && (
                            <button
                                aria-label="Profile"
                                className={profile?.handle === me.handle ? 'active' : ''}
                                onClick={() => router.get('/u/' + me.handle)}
                            >
                                <Icon name="user" />
                                <span>Profile</span>
                            </button>
                        )}
                        {me?.handle && (
                            <button
                                aria-label="Likes"
                                className={likes ? 'active' : ''}
                                onClick={() => router.get('/likes')}
                            >
                                <Icon name="heart" />
                                <span>Likes</span>
                            </button>
                        )}
                        {me?.handle && (
                            <button
                                className={items && path === '/notifications' ? 'active' : ''}
                                aria-label="Notifications"
                                onClick={() => router.get('/notifications')}
                            >
                                <Icon name="bell" />
                                <span>Notifications</span>
                            </button>
                        )}
                    </nav>
                    <button className="cta create" aria-label="New post" onClick={() => create()}>
                        <Icon name="plus" />
                        <span>New post</span>
                    </button>
                    <div className="bottom">
                        {me ? (
                            <button
                                aria-label="My profile"
                                onClick={() => (me.handle ? router.get('/u/' + me.handle) : open('edit'))}
                            >
                                <Avatar user={me} />
                                <span>@{me.handle}</span>
                            </button>
                        ) : (
                            <button aria-label="Sign in" onClick={() => open('login')}>
                                <Icon name="log-in" />
                                <span>Sign in</span>
                            </button>
                        )}
                    </div>
                </div>
                {modal && (
                    <Tools
                        shortcut={shortcut}
                        draftKey={draftKey}
                        key={modal}
                        me={me}
                        post={selected}
                        screen={modal}
                        close={close}
                    />
                )}
                <main>
                    <div className="top between">
                        {home ? (
                            <>
                                <Link className="mobile brand" href="/">
                                    <img className="hIcon" alt="Hense" src="/Hense-A-icon.svg" />
                                </Link>
                                <h1 className="desktop">Home</h1>
                                <div className="glass tabs">
                                    <button
                                        className={following ? '' : 'chosen'}
                                        onClick={() => (following ? router.get('/') : window.scrollTo(0, 0))}
                                    >
                                        For you
                                    </button>
                                    <button
                                        className={following ? 'chosen' : ''}
                                        onClick={() =>
                                            me
                                                ? router.get('/following')
                                                : (sessionStorage.setItem(
                                                      'hense.intent',
                                                      JSON.stringify({ action: 'following' }),
                                                  ),
                                                  open('join'))
                                        }
                                    >
                                        Following
                                    </button>
                                </div>
                            </>
                        ) : (
                            <div className="row">
                                <button
                                    aria-label="Back to feed"
                                    className="round"
                                    onClick={() => {
                                        const nav = (window as any).navigation;
                                        const prev = nav?.entries()[nav.currentEntry.index - 1]?.url;
                                        if (
                                            (prev && new URL(prev).origin === location.origin) ||
                                            (!nav &&
                                                (router.restore('internalVisit') ||
                                                    document.referrer.startsWith(location.origin + '/')))
                                        )
                                            history.back();
                                        else router.get('/');
                                    }}
                                >
                                    <Icon name="arrow-left" />
                                </button>
                                <h1>{title}</h1>
                            </div>
                        )}
                        {explore && <RepoLink />}
                        <div className="mobile member">
                            {me ? (
                                <button
                                    aria-label="My profile"
                                    onClick={() => (me.handle ? router.get('/u/' + me.handle) : open('edit'))}
                                >
                                    <Avatar user={me} />
                                </button>
                            ) : (
                                <button className="loginMobile" onClick={() => open('login')}>
                                    Sign in
                                </button>
                            )}
                        </div>
                    </div>
                    {home && (
                        <div className="compose row">
                            {me ? <Avatar user={me} /> : <Icon name="square-pen" />}
                            <button className="flex" onClick={() => create()}>
                                What did you ask AI to do today?
                            </button>
                            <button aria-label="Add conversation" onClick={() => create('link')}>
                                <Icon name="link-2" />
                            </button>
                            <button aria-label="Attach media" onClick={() => create('media')}>
                                <Icon name="image" />
                            </button>
                        </div>
                    )}
                    {profile && (
                        <section className="section stack">
                            <div className="between">
                                <Avatar user={profile} />
                                <div className="row">
                                    <Follow user={{ ...profile, following: profileFollowing }} />
                                    {me?.handle !== profile.handle && profile.handle !== 'local' && (
                                        <Safety target={profile.publicId} handle={profile.handle} />
                                    )}
                                </div>
                                {me?.handle === profile.handle && (
                                    <button className="round" aria-label="Edit profile" onClick={() => open('edit')}>
                                        <Icon name="settings" />
                                    </button>
                                )}
                            </div>
                            <div>
                                <h1>{profile.name || profile.handle}</h1>
                                <small>@{profile.handle}</small>
                            </div>
                            <p>{profile.bio}</p>
                            {me?.handle === profile.handle && (
                                <div className="row">
                                    <Link className="muted" href="/blocked">
                                        Blocked accounts
                                    </Link>
                                    {me.moderator && (
                                        <Link className="accent" href="/moderation">
                                            Reports
                                        </Link>
                                    )}
                                </div>
                            )}
                            <h2>Posts</h2>
                        </section>
                    )}
                    {explore && (
                        <div className="section">
                            <Search query={query} tool={tool} />
                            <div className="toolStrip">
                                {(tool ? [tool, ...tools.filter((n) => n !== tool)] : tools).map((n) => (
                                    <Link
                                        className={'row tool ' + (tool === n ? 'accent' : '')}
                                        key={n}
                                        href={exploreUrl(query, tool === n ? '' : n)}
                                    >
                                        <Tool name={n} />
                                        {tool === n && <Icon name="x" />}
                                    </Link>
                                ))}
                            </div>
                            {tool && (
                                <Link className="row accent filterClear" href={exploreUrl(query, '')}>
                                    {tool}
                                    <Icon name="x" />
                                </Link>
                            )}
                            {people.length > 0 && (
                                <div className="stack matches">
                                    <h2>People</h2>
                                    {people.map((p) => (
                                        <Link key={p.handle} className="row" href={'/u/' + p.handle}>
                                            <Avatar user={p} />
                                            <b>{p.name}</b>
                                            <small>@{p.handle}</small>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                    {items && <Activity items={items} path={path} />}
                    {posts.map((post) => (
                        <Card
                            key={post.id}
                            post={post}
                            detail={detail}
                            remove={() => {
                                select(post);
                                open('delete');
                            }}
                        />
                    ))}
                    {next && (
                        <div className="section">
                            <a
                                className="soft full"
                                href={nextHref}
                                rel="next"
                                aria-disabled={loading}
                                onClick={(event) => {
                                    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                                    event.preventDefault();
                                    if (!loading) more();
                                }}
                            >
                                {loading ? 'Loading…' : 'Load more'}
                            </a>
                        </div>
                    )}
                    {!items && !people.length && !posts.length && (
                        <div className="empty stack">
                            <h2>
                                {following
                                    ? 'Follow people to see their posts here'
                                    : likes
                                      ? 'No likes yet'
                                      : query
                                        ? 'No matches'
                                        : 'No posts yet'}
                            </h2>
                            <Link className="accent" href={following ? '/explore' : '/'}>
                                {following ? 'Explore' : 'Back to feed'}
                            </Link>
                        </div>
                    )}
                </main>
                <aside>
                    {!explore && <Search query={query} tool={tool} />}
                    {!me && (
                        <div className="panel intro">
                            <h1>See what people are doing with AI</h1>
                            <p>Discover what's possible with AI through the people using it.</p>
                            <button className="cta" onClick={() => open('join')}>
                                Join Hense
                            </button>
                        </div>
                    )}
                    <div className="panel">
                        <h2>Explore by tool</h2>
                        {tools.map((name) => (
                            <Link className="row tool" key={name} href={exploreUrl(query, name)}>
                                <Tool name={name} />
                                <Icon name="chevron-right" />
                            </Link>
                        ))}
                    </div>
                    <RepoLink />
                    <PolicyLinks />
                </aside>
            </div>
        </Community>
    );
}
