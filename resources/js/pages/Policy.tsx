type Props = { title: string; privacy: boolean; operator: string; contact: string };

function Privacy() {
    return (
        <>
            <p>
                You can browse Hense without an account. When you share a post, anyone can read it, including a preview
                of your AI conversation if one is available.
            </p>
            <h2>What can other people see?</h2>
            <p>
                Profiles, posts, replies, photos, videos and chat previews are public. They can appear in search results
                and people can copy or share them outside Hense.
            </p>
            <p>
                Your account email stays private. We show the number of likes, but keep the list of people who liked a
                post private. We don’t display follower counts.
            </p>
            <h2>What happens when you share a chat?</h2>
            <p>
                When you paste a link, we check it with the AI service. If the check succeeds, we temporarily store the
                link and a preview of up to four messages for your draft. We check the link again when you publish.
            </p>
            <p>
                Once you publish, the preview stays with your post. Signed-in members can follow the link to the full
                chat. Anyone who has the public link may also open it directly, including parts that don’t appear on
                Hense.
            </p>
            <p>
                <strong>The preview stays public even if you delete or stop sharing the original chat.</strong> The link
                may stop working. To remove the preview from Hense, delete your post. Copies elsewhere may remain.
            </p>
            <h2>What information do we collect?</h2>
            <p>
                To create an account, you need an email address for verification and recovery. We save the public part
                of your passkey to check sign-ins. Your fingerprint or face scan stays on your device.
            </p>
            <p>
                We store the profile details and content you share, along with your likes, follows, blocks and reports.
                We also receive information when someone mentions you, shares a conversation about you or reports your
                account. If you email us, we receive your address and message.
            </p>
            <p>
                We count how often guests open previews. For members, we record the days you open someone else’s preview
                or follow their link to the full chat. This record doesn’t identify the chat. We use these figures,
                posts and replies to measure activity.
            </p>
            <p>
                We use your IP address and email to prevent abuse. Essential cookies keep you signed in and protect your
                account. Your browser can keep unfinished posts and replies until you close the tab.
            </p>
            <h2>Why are we allowed to use this information?</h2>
            <p>
                We use account details, content and social activity to provide the service you sign up for under our{' '}
                <a href="/terms">Terms of Use</a>. For example, we use your follows to show posts from people you
                follow.
            </p>
            <p>
                We have a legitimate interest in measuring use, protecting accounts, reviewing reports and answering
                enquiries. We also use or share information when the law requires it, for example to comply with a
                binding court order.
            </p>
            <h2>Who has access?</h2>
            <p>
                Administrators can review account details and moderators can review reports. Hetzner hosts Hense and
                stores files and backups. Cloudflare handles website traffic and helps protect Hense. Resend delivers
                account emails. Cloudflare and Google’s Gmail handle email you send us.
            </p>
            <p>
                Some providers may process information outside the European Economic Area, including in the US.
                Depending on the provider, safeguards may include an EU decision recognising adequate protection or
                contract terms approved by the European Commission. <a href="#contact">Contact us</a> for details or a
                copy of the applicable safeguards.
            </p>
            <p>
                The AI service receives a request from Hense when we check a link. If you open the original chat, you
                visit that service directly and its privacy policy applies.
            </p>
            <h2>How long do we keep information?</h2>
            <p>
                Draft previews expire after 30 minutes. If you’re still writing, Hense may check the link again to
                refresh the preview. We remove expired previews once a day, including those from discarded drafts.
                Published previews have no time limit.
            </p>
            <p>
                We keep your account and posts until they’re deleted. Hiding a post or suspending an account doesn’t
                delete its content. We may keep it to review reports and appeals. If you can’t access your account,{' '}
                <a href="#contact">contact us</a> to request deletion.
            </p>
            <p>
                Each day we remove expired sign-in codes, member activity records for chat views older than 14 days and
                unused uploads older than seven days.
            </p>
            <p>
                Deleting your account removes your profile, passkeys, posts, replies, likes and follows from Hense. Your
                files stop being available while we finish deleting them. Encrypted backups may retain deleted
                information for about six months.
            </p>
            <p>
                We may keep limited records of moderation decisions after deletion so we can review past actions. We
                keep correspondence as needed to handle your enquiry or any related dispute.
            </p>
            <h2>Your rights</h2>
            <p>
                Use Edit profile to update your details or delete your account. You can also{' '}
                <a href="#contact">email us</a> to ask for a copy of your information, correct it, have it erased, limit
                its use or transfer it to another service. We may need to confirm your identity.
            </p>
            <p>
                <strong>You can object to uses based on our legitimate interests.</strong> Tell us how the use affects
                you so we can review your request. You can also complain to your local data protection authority.
            </p>
        </>
    );
}

function Terms() {
    return (
        <>
            <p>
                Hense is a place to share what you do with AI and the conversations behind it. By creating an account,
                you agree to these terms. Our <a href="/privacy">Privacy Policy</a> explains how we use your
                information.
            </p>
            <h2>Your account</h2>
            <p>
                Use an email address you control. Keep your email, verification codes and passkeys secure. Don’t
                impersonate anyone or use another person’s account.
            </p>
            <h2>Sharing AI conversations</h2>
            <p>
                Each post needs a public link to an AI conversation. Anyone can see your post, attachments and a preview
                of up to four messages when available. Signed-in members can follow the link while the original chat is
                public.
            </p>
            <p>
                Check the entire chat and any attachments before posting. Remove passwords, confidential work and
                personal details you don’t have permission to share. Only publish material you have the right to share
                and follow the AI service’s terms.
            </p>
            <p>
                People and search engines may copy what you publish. Editing or unsharing the original chat won’t change
                the preview saved on Hense.
            </p>
            <h2>Who owns your content?</h2>
            <p>
                You keep the rights you have in your content. You give Hense permission to store, format and display it
                worldwide to run the service, including showing previews when people share posts. You can still publish
                it elsewhere. We don’t pay royalties for this use.
            </p>
            <p>
                This permission ends when the content is deleted, except for copies kept temporarily in backups or
                required by law.
            </p>
            <h2>Community rules</h2>
            <p>
                Don’t harass, exploit or deceive people. Don’t post illegal content, violate anyone’s rights, send spam
                or share malicious links. Don’t disrupt Hense or try to get around its security measures.
            </p>
            <h2>Reports, removals and suspensions</h2>
            <p>
                Use the menu on a post or profile to report a problem or block someone. You can also{' '}
                <a href="#contact">email us</a> without an account. To report illegal content, include the exact link,
                why you believe it’s illegal and a statement that your report is accurate and complete to the best of
                your knowledge. Include your name and email unless you’re reporting suspected child sexual abuse or
                exploitation, including grooming. Send links only, never copies of abusive material.
            </p>
            <p>
                We check links when you prepare and publish a post. We limit repeated requests to prevent abuse.
                Moderators review reports and may remove posts or suspend accounts that break these rules. If you think
                we made a mistake, email us with the post link or account handle and explain why you’d like us to review
                the decision.
            </p>
            <h2>AI answers and outside services</h2>
            <p>
                AI can make mistakes. Check important information before acting on it. Other providers control the chats
                and apps you open through external links. They may change or remove them at any time.
            </p>
            <h2>Our responsibilities</h2>
            <p>
                We can’t guarantee that Hense will always be available or that every post is accurate. Nothing in these
                terms limits your rights as a consumer or excludes any responsibility we have under applicable law.
            </p>
            <h2>Leaving Hense</h2>
            <p>
                Delete a post from its menu to remove it and the discussion below it. To delete your account, go to Edit
                profile and confirm with your passkey. To stop sharing the original chat, remove its public link at the
                AI service as well.
            </p>
            <h2>Changes to these terms</h2>
            <p>
                We may update these terms as Hense or the law changes. We’ll post the latest version here, tell you
                about significant changes and ask for your agreement when required.
            </p>
        </>
    );
}

export default function Policy({ title, privacy, operator, contact }: Props) {
    return (
        <div className="policy" role="main">
            <a href="/">
                <img src="/Hense-A.svg" alt="Hense home" />
            </a>
            <h1>{title}</h1>
            <p>
                Last updated <time dateTime="2026-12-29">29 December 2026</time>
            </p>
            {privacy ? <Privacy /> : <Terms />}
            <h2 id="contact">Contact</h2>
            <p>
                {operator} operates Hense{privacy ? ' and is responsible for your personal data' : ''}. Email{' '}
                <a href={'mailto:' + contact}>{contact}</a>. Never send passkeys or verification codes.
            </p>
            <footer>
                <a href="/">Home</a>
                <a href={privacy ? '/terms' : '/privacy'}>{privacy ? 'Terms of Use' : 'Privacy Policy'}</a>
            </footer>
        </div>
    );
}
