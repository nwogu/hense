import { SignInToRead } from './Social';
import { Tool } from './Providers';
import type { Post } from './pages/Feed';

export function Conversation({ post }: { post: Post }) {
    const { provider, models, source, demo, available, id } = post;
    const enabled = available && provider && !demo;
    const card = (
        <>
            <span className="chatProvider">
                <Tool name={provider} />
            </span>
            {models.length > 0 && (
                <span className={'chatModels' + (models.length === 1 && models[0].length <= 14 ? ' solo' : '')}>
                    {models.map((model) => (
                        <span key={model}>{model}</span>
                    ))}
                </span>
            )}
            {enabled ? (
                <span className="chatOpen">
                    Open chat
                    <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    >
                        <path d="M5 19 19 5M5 5h14v14" />
                    </svg>
                </span>
            ) : (
                <small className="push muted">{demo ? 'Demo chat' : 'Link unavailable'}</small>
            )}
        </>
    );
    if (!enabled) return <div className="chat">{card}</div>;
    return source ? (
        <a className="chat" href={source} target="_blank" rel="noopener noreferrer">
            {card}
        </a>
    ) : (
        <SignInToRead id={id}>{card}</SignInToRead>
    );
}
