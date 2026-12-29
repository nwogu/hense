import { PolicyLinks } from './PolicyLinks';
import { CharacterCounter, postLimit } from './CharacterCounter';
import { ModelTags, modelLimit } from './ModelTags';
import { identify, linkIssue } from './Providers';
import { Icon } from './Icon';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, usePage } from '@inertiajs/react';
import { Conversation } from './Conversation';
import type { Post } from './pages/Feed';
export type Profile = {
    publicId?: string;
    moderator?: boolean;
    handle: string;
    name: string;
    bio: string;
    avatar: string;
};
type Screen = 'join' | 'recover' | 'login' | 'code' | 'register' | 'edit' | 'post' | 'delete' | 'deleteAccount';
export function Avatar({ user }: { user: Profile }) {
    return user.avatar ? (
        <img alt="" className="initial" src={'/media/' + user.avatar} />
    ) : (
        <div className="initial">{(user.name || user.handle || 'H')[0].toUpperCase()}</div>
    );
}
export function Tools({
    screen,
    shortcut,
    draftKey,
    close,
    me,
    post,
}: {
    screen: Screen;
    shortcut: string;
    draftKey: string;
    close: () => void;
    me: Profile | null;
    post?: Post;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const { csrf } = usePage().props;
    const [keys, listKeys] = useState<{ id: string; added: string; label: string }[]>([]);
    const [step, set] = useState<Screen>(screen);
    const [purpose, reason] = useState<'join' | 'recover'>(screen === 'recover' ? 'recover' : 'join');
    const [email, mail] = useState(''),
        [code, digits] = useState(''),
        [options, registration] = useState<any>();
    const [busy, status] = useState(''),
        [error, warn] = useState('');
    const [profile, change] = useState<Profile>(me || { name: '', handle: '', bio: '', avatar: '' });
    type Draft = {
        url: string;
        description: string;
        tags: string[];
        media: { id: string; video: boolean } | null;
        alt: string;
        preview: { id: string; messages: Post['messages']; expires: number } | null;
    };
    const storageKey = 'hense.draft.' + draftKey;
    const [saved] = useState<Partial<Draft>>(() => {
        try {
            return screen === 'post' && draftKey ? JSON.parse(sessionStorage.getItem(storageKey) || '{}') : {};
        } catch {
            return {};
        }
    });
    const [url, link] = useState(saved.url || ''),
        [description, describe] = useState(saved.description || ''),
        [tags, choose] = useState<string[]>(saved.tags || []);
    const [preview, show] = useState<Draft['preview']>(saved.preview || null);
    const [media, attach] = useState<Draft['media']>(saved.media || null),
        [alt, caption] = useState(saved.alt || '');
    const [progress, percent] = useState(0);
    const [existing, previous] = useState('');

    const [expired, expire] = useState(!!saved.preview && saved.preview.expires <= Date.now());

    const [stored, storedOk] = useState(true);
    const dirty = !!(url || description || media || tags.length);
    useEffect(() => {
        if (step !== 'post' || !draftKey) return;
        try {
            if (dirty)
                sessionStorage.setItem(
                    storageKey,
                    JSON.stringify({ url: linkIssue(url) ? '' : url, description, tags, preview, media, alt }),
                );
            else sessionStorage.removeItem(storageKey);
            storedOk(true);
        } catch {
            storedOk(false);
        }
    }, [step, storageKey, url, description, tags, preview, media, alt]);
    useEffect(() => {
        if (!preview) {
            expire(false);
            return;
        }
        const timer = setTimeout(() => expire(true), Math.max(0, preview.expires - Date.now()));
        return () => clearTimeout(timer);
    }, [preview]);
    const locked = (step === 'deleteAccount' && !!busy) || busy === 'Publishing…' || busy === 'Uploading';
    function dismiss() {
        if (!locked && (stored || confirm('Draft storage is unavailable. Close without saving?'))) close();
    }

    const file = useRef<HTMLInputElement>(null);
    useEffect(() => {
        ref.current?.showModal();
        if (screen === 'post') {
            if (shortcut === 'media') file.current?.click();
            else
                ref.current
                    ?.querySelector<HTMLElement>(shortcut === 'link' && !preview ? 'input[type=url]' : 'textarea')
                    ?.focus();
        }
    }, []);
    useEffect(() => {
        ref.current?.scrollTo(0, 0);
        warn('');
    }, [step]);
    async function api(path: string, body: unknown = {}, signal?: AbortSignal) {
        const r = await fetch('/' + path, {
            method: 'POST',
            signal,
            headers: {
                'X-CSRF-TOKEN': String(csrf),
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify(body),
        });
        const data = await r.json().catch(() => ({}));
        if (data.expired) {
            expire(true);
            issue('');
        }
        if (!r.ok) throw Error(data.error || 'Please reload the page and try again.');
        return data;
    }
    async function run(label: string, action: () => Promise<void>) {
        if (busy) return;
        status(label);
        warn('');
        try {
            await action();
        } catch (e) {
            warn(
                e instanceof DOMException
                    ? 'Passkey request didn’t finish. Please try again.'
                    : e instanceof Error
                      ? e.message
                      : 'Please try again.',
            );
        } finally {
            status('');
        }
    }
    function next(s: Screen) {
        set(s);
        if (s === 'join' || s === 'recover') reason(s);
    }
    function finish() {
        if (screen === 'post') sessionStorage.setItem('hense.compose', 'yes');
        location.reload();
    }
    async function changePasskey(action: 'additional' | 'remove', key?: string) {
        const path = 'auth/' + action;
        const result = await api(path, { key });
        if (!result.reverify) return result;

        await verifyPasskey(result.reverify.publicKey, 'reverify');
        status(action === 'remove' ? 'Removing…' : 'Waiting for your new passkey…');
        const retry = await api(path, { key });
        if (retry.reverify) throw Error('Verification expired. Try again.');
        return retry;
    }
    async function verifyPasskey(
        options: PublicKeyCredentialRequestOptionsJSON,
        action: 'reverify' | 'delete-account',
    ) {
        status('Verify with an existing passkey…');
        const credential = await navigator.credentials
            .get({
                publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options),
            })
            .catch((error) => {
                if (!(error instanceof DOMException)) throw error;
                throw Error('Verification didn’t finish. Choose an existing Hense passkey and try again.');
            });
        if (!credential) throw Error('Verification cancelled.');
        await api('auth/' + action, { credential: (credential as PublicKeyCredential).toJSON() });
    }
    async function saveAdditionalPasskey(options: PublicKeyCredentialCreationOptionsJSON) {
        const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(options);
        let key;
        try {
            key = await navigator.credentials.create({ publicKey });
        } catch (error) {
            if (!(error instanceof DOMException)) throw error;
            if (error.name === 'InvalidStateError')
                throw Error(
                    'A Hense passkey is already saved here. Choose another password manager or security key to add a backup.',
                );
            throw Error('Couldn’t save a new passkey. Try again or choose another password manager.');
        }
        if (!key) throw Error('Passkey creation cancelled.');
        await api('auth/register', { credential: (key as PublicKeyCredential).toJSON() });
    }
    function pass(register: boolean) {
        void run('Waiting for your passkey…', async () => {
            if (!window.PublicKeyCredential || !PublicKeyCredential.parseCreationOptionsFromJSON)
                throw Error('Use a recent browser with passkey support to sign in with a passkey.');
            const key = register
                ? await navigator.credentials.create({
                      publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options.publicKey),
                  })
                : await navigator.credentials.get({
                      publicKey: PublicKeyCredential.parseRequestOptionsFromJSON((await api('auth/begin')).publicKey),
                  });
            if (!key) throw Error('Try again.');
            await api(register ? 'auth/register' : 'auth/signin', {
                credential: (key as PublicKeyCredential).toJSON(),
            });
            finish();
        });
    }
    function send() {
        void run('Sending…', async () => {
            await api('auth/send', { email, purpose });
            digits('');
            set('code');
        });
    }
    function upload(f: File) {
        if (step === 'edit' && !['image/png', 'image/jpeg'].includes(f.type)) {
            warn('Choose a JPG or PNG profile photo.');
            return;
        }
        const image = f.type.startsWith('image/');
        if (f.size > (image ? 10 : 50) * 1048576) {
            warn('Images can be up to 10 MB and videos up to 50 MB.');
            return;
        }
        percent(0);
        void run(
            'Uploading',
            () =>
                new Promise<void>((resolve, reject) => {
                    const x = new XMLHttpRequest();
                    x.open('POST', '/upload');
                    x.setRequestHeader('X-CSRF-TOKEN', String(csrf));
                    x.setRequestHeader('Content-Type', 'application/octet-stream');
                    x.upload.onprogress = (e) => percent(Math.round((100 * e.loaded) / e.total));
                    x.responseType = 'json';
                    x.onload = () => {
                        if (x.status !== 200 || !x.response?.id) {
                            reject(Error(x.response?.error || 'Upload failed. Please try again.'));
                            return;
                        }
                        if (step === 'edit') change({ ...profile, avatar: x.response.id });
                        else attach(x.response);
                        resolve();
                    };
                    x.onerror = () => reject(Error('Upload interrupted. Try again.'));
                    x.send(f);
                }),
        );
    }
    const [checking, checkingNow] = useState(false);
    const [retry, again] = useState(0);
    const [linkError, issue] = useState('');
    const [editing, editLink] = useState(false);
    useEffect(() => {
        if (step !== 'post' || !url || editing || (preview && !expired)) return;
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            if (linkIssue(url)) {
                issue(linkIssue(url));
                return;
            }
            checkingNow(true);
            try {
                const result = await api('write/preview', { url }, controller.signal);
                if (controller.signal.aborted) return;
                expire(false);
                show({ ...result, expires: Date.now() + 30 * 60000 });
                warn('');
            } catch (e) {
                if (!controller.signal.aborted)
                    issue(
                        e instanceof Error && e.message.includes('busy')
                            ? e.message
                            : ['Lovable', 'Replit', 'Bolt'].includes(identify(url)?.name || '')
                              ? 'We couldn’t read a public conversation here. A project or app alone can’t be posted.'
                              : e instanceof Error
                                ? e.message
                                : 'Unable to check this link.',
                    );
            } finally {
                if (!controller.signal.aborted) checkingNow(false);
            }
        }, 450);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [url, step, retry, expired, editing, preview]);
    function update(value: string) {
        const normalized = value.trim();
        if (normalized !== url) choose([]);
        link(normalized);
        show(null);
        previous('');
        warn('');
        issue('');
        editLink(false);
        checkingNow(false);
    }
    const feedback = checking ? (
        <small role="status">Checking {identify(url)?.name}…</small>
    ) : linkError ? (
        <div role="alert" className="between">
            <small className="notice">{linkError}</small>
            {!linkIssue(url) && (
                <button
                    className="accent"
                    onClick={() => {
                        issue('');
                        again((n) => n + 1);
                    }}
                >
                    Retry
                </button>
            )}
        </div>
    ) : null;
    const title = {
        join: 'Join Hense',
        login: 'Welcome back',
        recover: 'Recover your account',
        code: 'Check your email',
        register: purpose === 'join' ? 'Create your passkey' : 'Replace your passkey',
        edit: me?.handle ? 'Edit profile' : 'Set up your profile',
        post: 'New post',
        delete: 'Delete this post?',
        deleteAccount: 'Delete your account?',
    }[step];
    let content: ReactNode;
    if (step === 'login')
        content = (
            <>
                <button className="cta" onClick={() => pass(false)}>
                    <Icon name="fingerprint" />
                    Sign in with a passkey
                </button>
                <button onClick={() => next('recover')}>Lost your passkey?</button>
                <button className="accent" onClick={() => next('join')}>
                    Join Hense
                </button>
                <PolicyLinks />
            </>
        );
    else if (step === 'join' || step === 'recover')
        content = (
            <form
                className="stack"
                onSubmit={(e) => {
                    e.preventDefault();
                    send();
                }}
            >
                <p className="muted">
                    {step === 'join'
                        ? 'Verify your email, then create a passkey.'
                        : 'Verify your account email to set up a replacement passkey.'}
                </p>
                <label>
                    Email address
                    <input
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => mail(e.target.value)}
                    />
                </label>
                <button className="cta" disabled={!!busy}>
                    Send code
                </button>
                {step === 'join' && (
                    <small>
                        By joining, you agree to the{' '}
                        <a className="accent" href="/terms" target="_blank" rel="noopener">
                            Terms
                        </a>
                        . See how we use your data in our{' '}
                        <a className="accent" href="/privacy" target="_blank" rel="noopener">
                            Privacy Policy
                        </a>
                        .
                    </small>
                )}
                <button className="soft" type="button" onClick={() => next('login')}>
                    <Icon name="fingerprint" />
                    Sign in with a passkey
                </button>
            </form>
        );
    else if (step === 'code')
        content = (
            <form
                className="stack"
                onSubmit={(e) => {
                    e.preventDefault();
                    void run('Verifying…', async () => {
                        registration(await api('auth/verify', { email, code }));
                        set('register');
                    });
                }}
            >
                <p>Enter the six-digit code for {email}. It expires in 10 minutes.</p>
                {window.location.hostname === 'localhost' && (
                    <a className="accent" href="http://localhost:8027" target="_blank" rel="noreferrer">
                        Open local inbox ↗
                    </a>
                )}
                <label>
                    Verification code
                    <input
                        required
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        value={code}
                        onChange={(e) => digits(e.target.value)}
                    />
                </label>
                <button className="cta">Verify email</button>
                <div className="between">
                    <button type="button" onClick={() => next(purpose)}>
                        Change email
                    </button>
                    <button type="button" onClick={send}>
                        Resend code
                    </button>
                </div>
            </form>
        );
    else if (step === 'register')
        content = (
            <>
                <p>
                    {purpose === 'join'
                        ? 'Use your device unlock to sign in next time. You won’t need to type your email.'
                        : 'Creating a new passkey will disable your previous passkeys and sign out other devices.'}
                </p>
                <button className="cta" onClick={() => pass(true)}>
                    {title}
                </button>
                <button onClick={() => next(purpose)}>Start again</button>
            </>
        );
    else if (step === 'edit')
        content = (
            <form
                className="stack"
                onSubmit={(e) => {
                    e.preventDefault();
                    void run('Saving…', async () => {
                        const result = await api('write/profile', profile);
                        if (
                            sessionStorage.getItem('hense.compose') ||
                            sessionStorage.getItem('hense.resume') ||
                            sessionStorage.getItem('hense.intent')
                        )
                            location.reload();
                        else location.assign('/u/' + result.handle);
                    });
                }}
            >
                <div className="row">
                    <Avatar user={profile} />
                    <button type="button" className="soft" onClick={() => file.current?.click()}>
                        Choose photo
                    </button>
                    {profile.avatar && (
                        <button type="button" onClick={() => change({ ...profile, avatar: '' })}>
                            Remove
                        </button>
                    )}
                </div>
                <label>
                    Display name
                    <input
                        maxLength={60}
                        required
                        value={profile.name}
                        onChange={(e) => change({ ...profile, name: e.target.value })}
                    />
                </label>
                <label>
                    Handle
                    <input
                        placeholder="your_handle"
                        minLength={3}
                        maxLength={24}
                        required
                        pattern="[a-zA-Z0-9_]+"
                        value={profile.handle}
                        onChange={(e) => change({ ...profile, handle: e.target.value })}
                    />
                </label>
                <label>
                    Bio
                    <textarea
                        maxLength={240}
                        placeholder="What are you building?"
                        value={profile.bio}
                        onChange={(e) => change({ ...profile, bio: e.target.value })}
                    />
                </label>
                <button className="cta" disabled={!!busy}>
                    Save profile
                </button>
                {me?.handle && (
                    <details
                        onToggle={(e) => {
                            if (e.currentTarget.open)
                                void run('Loading…', async () => listKeys(await api('auth/keys')));
                        }}
                    >
                        <summary>Manage passkeys</summary>
                        <div className="stack keylist">
                            {keys.map((key, i) => (
                                <div className="between" key={key.id}>
                                    <div>
                                        {key.label || 'Passkey ' + (i + 1)}
                                        <button
                                            className="accent mini"
                                            type="button"
                                            onClick={() => {
                                                const label = prompt(
                                                    'Name this passkey, for example Work laptop',
                                                    key.label,
                                                );
                                                if (label !== null)
                                                    void run('Saving…', async () => {
                                                        await api('auth/label', { key: key.id, label });
                                                        listKeys(await api('auth/keys'));
                                                    });
                                            }}
                                        >
                                            Rename
                                        </button>
                                        <small> · {key.added} UTC</small>
                                    </div>
                                    {keys.length > 1 && (
                                        <button
                                            type="button"
                                            className="danger"
                                            onClick={() => {
                                                if (
                                                    confirm(
                                                        'Remove ' +
                                                            (key.label || 'Passkey ' + (i + 1)) +
                                                            ' and sign out other devices?',
                                                    )
                                                )
                                                    void run('Removing…', async () => {
                                                        await changePasskey('remove', key.id);
                                                        listKeys(await api('auth/keys'));
                                                    });
                                            }}
                                        >
                                            Remove key
                                        </button>
                                    )}
                                </div>
                            ))}
                            <button
                                type="button"
                                className="soft"
                                onClick={() =>
                                    run('Waiting for your new passkey…', async () => {
                                        const options = await changePasskey('additional');
                                        await saveAdditionalPasskey(options.publicKey);
                                        listKeys(await api('auth/keys'));
                                    })
                                }
                            >
                                Add a passkey
                            </button>
                        </div>
                    </details>
                )}
                <button
                    type="button"
                    onClick={() =>
                        run('Signing out…', async () => {
                            await api('auth/logout');
                            sessionStorage.removeItem('hense.compose');
                            location.assign('/');
                        })
                    }
                >
                    Sign out
                </button>
                <PolicyLinks />
                <button className="danger" type="button" onClick={() => next('deleteAccount')}>
                    Delete account
                </button>
            </form>
        );
    else if (step === 'deleteAccount')
        content = (
            <>
                {me?.moderator ? (
                    <p>
                        Transfer your moderation role before deleting your account.{' '}
                        <a className="accent" href="/privacy#contact" target="_blank" rel="noopener">
                            Contact Hense
                        </a>
                    </p>
                ) : (
                    <>
                        <p>
                            This permanently deletes your profile, posts, uploads, replies, likes and follows.
                            Discussions under your posts will also disappear.
                        </p>
                        <p className="muted">
                            Your original chats stay with their providers. Confirm with your passkey to delete your
                            account.
                        </p>
                        <button
                            type="button"
                            className="soft danger"
                            onClick={() =>
                                run('Deleting…', async () => {
                                    const result = await api('auth/begin-delete');
                                    await verifyPasskey(result.reverify.publicKey, 'delete-account');
                                    try {
                                        for (const key of ['hense.compose', 'hense.intent', 'hense.resume'])
                                            sessionStorage.removeItem(key);
                                        if (draftKey) {
                                            sessionStorage.removeItem(storageKey);
                                            for (const key of Object.keys(sessionStorage)) {
                                                if (
                                                    key.startsWith('hense.replies.') &&
                                                    (key.endsWith('.' + draftKey) ||
                                                        key.endsWith('.' + draftKey + '.saved'))
                                                )
                                                    sessionStorage.removeItem(key);
                                            }
                                        }
                                    } finally {
                                        location.replace('/');
                                    }
                                })
                            }
                        >
                            Permanently delete account
                        </button>
                    </>
                )}
                <button type="button" onClick={() => next('edit')}>
                    Cancel
                </button>
            </>
        );
    else if (step === 'delete')
        content = (
            <>
                <p>This removes the post from Hense. The original chat stays where you shared it.</p>
                <button
                    className="soft danger"
                    onClick={() =>
                        run('Deleting…', async () => {
                            await api('write/delete', { id: post?.id });
                            location.assign('/');
                        })
                    }
                >
                    Delete post
                </button>
            </>
        );
    else
        content = (
            <>
                <textarea
                    aria-label="Description"
                    rows={2}
                    className="composebox"
                    maxLength={postLimit}
                    placeholder="What did you ask AI to do today?"
                    value={description}
                    onChange={(e) => describe(e.target.value)}
                />
                <CharacterCounter value={description} limit={postLimit} />
                {preview ? (
                    <>
                        <div className="between">
                            <small className="accent row">
                                <Icon name="check" />
                                Public conversation
                            </small>
                            <button
                                className="muted"
                                onClick={() => {
                                    editLink(true);
                                    checkingNow(false);
                                    issue('');
                                    show(null);
                                    requestAnimationFrame(() =>
                                        ref.current?.querySelector<HTMLInputElement>('input[type=url]')?.select(),
                                    );
                                }}
                            >
                                Change link
                            </button>
                        </div>
                        <div className="compact">
                            <Conversation
                                key={preview.id}
                                post={{ source: url, messages: preview.messages, models: tags }}
                            />
                        </div>
                        {feedback}
                        <ModelTags key={url} url={url} tags={tags} choose={choose} />
                    </>
                ) : (
                    <>
                        <label>
                            Public conversation
                            <input
                                type="url"
                                placeholder="Paste a public chat link"
                                value={url}
                                onChange={(e) => update(e.target.value)}
                                onBlur={() => editLink(false)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') editLink(false);
                                }}
                            />
                        </label>
                        {feedback}
                    </>
                )}
                {media ? (
                    <>
                        {media.video ? (
                            <video className="thumb" controls playsInline src={'/media/' + media.id} />
                        ) : (
                            <img className="thumb" alt={alt} src={'/media/' + media.id} />
                        )}
                        <input
                            maxLength={300}
                            value={alt}
                            onChange={(e) => caption(e.target.value)}
                            placeholder={media.video ? 'Describe this video' : 'Describe this image'}
                        />
                        <button
                            onClick={() => {
                                attach(null);
                                caption('');
                            }}
                        >
                            Remove attachment
                        </button>
                    </>
                ) : null}
                <small>
                    Check the full chat for private details. Members can open it. Up to four messages stay public on
                    Hense even if you stop sharing the original.
                </small>
                <div className="posttools">
                    {!media ? (
                        <button
                            type="button"
                            className="filepick"
                            title="JPG or PNG up to 10 MB · MP4 or WebM up to 50 MB"
                            onClick={() => file.current?.click()}
                        >
                            <Icon name="image" />
                            Add media
                        </button>
                    ) : (
                        <span />
                    )}
                    {existing ? (
                        <Link className="accent" href={'/p/' + existing}>
                            You already shared this chat. View post
                        </Link>
                    ) : (
                        <button
                            className="cta"
                            disabled={!preview || expired || !!busy || tags.length > modelLimit}
                            aria-label="Publish"
                            onClick={() =>
                                run('Publishing…', async () => {
                                    const result = await api('write/publish', {
                                        url,
                                        description,
                                        preview: preview?.id,
                                        media: media?.id,
                                        alt,
                                        models: tags,
                                    });
                                    if (result.existing) previous(result.id);
                                    else {
                                        sessionStorage.removeItem(storageKey);
                                        location.assign('/p/' + result.id);
                                    }
                                })
                            }
                        >
                            Publish post
                        </button>
                    )}
                </div>

                {dirty && (
                    <div className="between">
                        <small>{stored ? '' : 'Draft could not be saved'}</small>
                        <button
                            className="muted"
                            onClick={() => {
                                if (confirm('Discard this draft?')) {
                                    sessionStorage.removeItem(storageKey);
                                    close();
                                }
                            }}
                        >
                            Discard
                        </button>
                    </div>
                )}
            </>
        );
    return (
        <dialog
            className="editor"
            ref={ref}
            aria-label={title}
            onCancel={(e) => {
                e.preventDefault();
                dismiss();
            }}
        >
            <div className="stack">
                <div className="between">
                    <h1>
                        {['login', 'join'].includes(step) && <img className="hIcon" alt="" src="/Hense-A-icon.svg" />}
                        {title}
                    </h1>
                    <button className="round" aria-label="Close" disabled={locked} onClick={dismiss}>
                        <Icon name="x" />
                    </button>
                </div>
                <fieldset disabled={!!busy} className="stack">
                    {content}
                </fieldset>
                <input
                    hidden
                    ref={file}
                    type="file"
                    accept={step === 'edit' ? 'image/jpeg,image/png' : 'image/jpeg,image/png,video/mp4,video/webm'}
                    onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) upload(f);
                        e.target.value = '';
                    }}
                />
                {busy && (
                    <div role="status" className="accent">
                        {busy}
                        {busy === 'Uploading' ? ' ' + progress + '%' : ''}
                    </div>
                )}
                {error && (
                    <p className="notice" role="alert">
                        {error}
                    </p>
                )}
            </div>
        </dialog>
    );
}
