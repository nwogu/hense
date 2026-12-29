type Props = { title: string; privacy: boolean; operator: string; contact: string };

function Privacy() {
    return (
        <>
            <p>
                Hense is a public network for sharing what you do with AI. You can browse without an account. Search
                engines and people outside Hense can see public posts, profiles, replies, attachments and chat previews.
            </p>
            <h2>What happens to a shared chat?</h2>
            <p>
                When you paste a link, Hense checks the conversation with the provider. A successful check temporarily
                stores the link and up to four text messages, even if you discard the draft. The preview expires after
                30 minutes and is cleared during daily cleanup. Publishing saves a separate copy with your post.
                Signed-in members can open the original, including any parts missing from the preview. Anyone who
                already has the public link may be able to open it directly.
            </p>
            <p>
                The preview is a snapshot. Editing or unsharing the original doesn’t update or erase our copy. If we
                confirm a chat is unavailable, we hide the preview and link but keep the post. Delete the post on Hense
                to remove it here. Other people and search engines may still have copies.
            </p>
            <h2>Accounts and activity</h2>
            <p>
                We use your email for verification and account recovery. We store public passkey credentials, not your
                fingerprint, face scan or private key. Your email isn’t on your profile.
            </p>
            <p>
                We use your profile, posts, uploads, replies, likes, follows and blocks to provide the service. People
                can see like totals. Hense doesn’t publish a list of people who liked a post or display follower counts.
            </p>
            <p>
                We count guest preview opens by day. For members we record days when you open someone else’s preview. We
                use these records, posts and replies to measure activity. Administrators can review account information.
                Moderators can review reports and take action.
            </p>
            <h2>Why we process data</h2>
            <p>
                We use account and content data to provide the service you request. We rely on our legitimate interests
                in measuring use, securing accounts and preventing abuse for activity counts, request limits and
                moderation. We may also keep records to meet legal obligations.
            </p>
            <h2>Storage and service providers</h2>
            <p>
                We use session cookies to keep you signed in and protect requests. Your browser can store unfinished
                posts and replies in the current tab. Security checks use network addresses and email-based limits.
            </p>
            <p>
                Hetzner hosts Hense and stores files and backups. Cloudflare handles web traffic, including IP
                addresses. Resend delivers account emails. Cloudflare forwards messages you send to our contact address
                to Gmail. When we check a link, the linked service receives a request from Hense. Opening the original
                takes you to that service, where its privacy policy applies.
            </p>
            <h2>How long we keep data</h2>
            <p>
                We keep your account and published content until you delete them or we remove them. Daily cleanup clears
                expired verification records, member preview activity older than 14 days and unused uploads older than
                seven days. File removal is retried if storage is unavailable.
            </p>
            <p>
                When you delete your account, your profile, passkeys, posts, replies, likes and follows are removed from
                the live service. We queue uploads for deletion. Limited moderation records can remain for
                accountability. Encrypted backups can contain deleted data until they rotate out.
            </p>
            <h2>Your choices</h2>
            <p>
                Use Edit profile to correct your details or delete your account. You can also ask to access, correct,
                export, restrict or erase your data, or object to processing. You can complain to your local data
                protection authority. We may need to verify your identity before responding.
            </p>
        </>
    );
}
function Terms() {
    return (
        <>
            <p>
                Hense lets you publish the work you do with AI alongside the conversation that helped you do it. By
                creating an account, you agree to these terms.
            </p>
            <h2>Your account</h2>
            <p>
                Use an email you control and keep your email and passkeys secure. Don’t impersonate anyone or access
                another person’s account.
            </p>
            <h2>Before you post</h2>
            <p>
                Share only material you have the right to publish. Check the entire conversation, links and attachments
                for passwords, private information and confidential work. Get permission before sharing someone else’s
                private details. Follow the terms of the AI service you used.
            </p>
            <p>
                Hense stores a public preview of up to four messages and links members to the full shared conversation.
                A public preview may be indexed or copied. Changing the original doesn’t change the saved preview.
            </p>
            <h2>Your content</h2>
            <p>
                You keep the rights you have in your content. You give Hense a non-exclusive, worldwide, royalty-free
                licence to store, format and display it to operate the service, including public previews when someone
                shares a post. This permission ends when the content is deleted, except for copies needed for backup
                rotation or legal obligations.
            </p>
            <h2>Community rules</h2>
            <p>
                Don’t harass people, publish illegal or exploitative material, infringe others’ rights, spam, deceive
                people or distribute malicious links. Don’t interfere with the service or try to bypass its protections.
            </p>
            <p>
                Use the options on a post or profile to report abuse. We may remove content or suspend accounts for
                violations. Contact us if you think we made a mistake or need to report a rights violation.
            </p>
            <h2>AI and external links</h2>
            <p>
                AI answers can be inaccurate. Check important information before relying on it. External conversations
                and apps are controlled by their providers and may change or disappear.
            </p>
            <h2>Leaving Hense</h2>
            <p>
                You can delete posts from their options menu or delete your account in Edit profile. Deleting a post
                also deletes the discussion below it. To remove an original chat, use the provider’s sharing controls.
            </p>
        </>
    );
}
export default function Policy({ title, privacy, operator, contact }: Props) {
    return (
        <div className="policy">
            <a href="/">
                <img src="/Hense-A.svg" alt="Hense home" />
            </a>
            <h1>{title}</h1>
            {privacy ? <Privacy /> : <Terms />}
            <h2 id="contact">Contact</h2>
            <p>
                {operator} operates Hense{privacy ? ' and is responsible for your personal data' : ''}. Contact{' '}
                <a href={'mailto:' + contact}>{contact}</a>. Never send passkeys or verification codes.
            </p>
            <footer>
                <a href="/">Home</a>
                <a href={privacy ? '/terms' : '/privacy'}>{privacy ? 'Terms of Use' : 'Privacy Policy'}</a>
            </footer>
        </div>
    );
}
