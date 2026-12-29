# Local development

Start with the [quick start](../README.md#run-locally). Use a Linux or macOS shell, or WSL2 with Docker integration. The default tests use ports 8097, 8027 and 55439. Use one Compose project at a time.

The first run generates an ignored `.env` and builds the services. Run `npm run dev` again after changes. It exits when the site responds. Run `docker compose down` to stop it. Your database volume and uploads persist.

## Explore the demo

`npm run seed` adds three fictional profiles, three posts, likes, a follow and a nested reply. Run it twice without duplicating rows. Open Maya’s post, expand the Codex transcript, then open the replies. The demo has no external chats or working credentials. Create your own account to test posting. Keep the demo handles and example addresses reserved.

## Try it

1. Choose Join Hense or New post. Use an address such as reader@example.test. All email is captured in [Mailpit](http://localhost:8027). Anyone with access to this local inbox can see the codes. Never use it for production.
2. Enter the code, create a passkey, then choose a handle and name. To edit your avatar, bio or passkeys, open your profile and select Edit profile. After ten minutes, adding or removing a passkey prompts you to verify an existing passkey without signing out. Removing a key still signs out other sessions. Add a backup with a different authenticator. Recovery replaces all existing keys and invalidates other sessions.
3. Paste a public conversation link in New post. Hense checks the link automatically after you stop typing for 450 ms. Review the preview and optionally add text, model tags and one attachment. The local inspector reads the first four text messages at most. It checks access again at publication. Signed-in members can open the original from the post. Reusing the same link under one account opens its existing post.
4. JPG and PNG files are limited to 10 MiB and 24 megapixels. MP4 and WebM files are limited to 50 MiB. FFmpeg rewrites the video container without transcoding. Choose a browser-compatible codec. Uploads stay in storage/uploads. Author deletion removes the post and stops public access to its attachment.

## Reading and drafts

Click a post to open it. Use the share icon to copy its link. Authors can delete a post from the options menu. Use Load more for older posts.

The composer keeps a draft for the current account in this browser tab until publication or discard. Closing the tab ends that storage. Previews expire after 30 minutes and can be checked again. Daily cleanup removes expired preview and sign-in records and unreferenced uploads older than seven days.

## Social features

Guests can read inline previews and open replies. The full chat action opens sign-in. Hense omits the original URL from feed data and checks the session and local visibility at /original/{id} without contacting the provider. The provider still controls access for people who already have the public URL. Sign in to like, reply or follow a member. Open Likes to revisit your own liked posts. The public view exposes only the total number of likes. Following shows posts from accounts you follow. There are no public follow counts. The local CLI author is not an account and cannot be followed.

Hover or focus an author to see their profile card, or tap on mobile. Click Replies in the feed to expand the thread. On a post page replies start open. Selecting a deep reply highlights its parent. Click the parent reference to go back to it. Drafts are stored per tab. Sending after sign-in requires another explicit submit.

## Checks

Run these from the project root after starting and seeding the app. No AI account, cloud key or external transcript is needed.

```sh
npx playwright install chromium
npm run check
go vet ./...
go test ./...
npm run test:db
npm test
```

On Linux, use `npx playwright install --with-deps chromium` if system libraries are missing. Run the browser tests sequentially. Use the local database and Mailpit only.

The database tests create and drop a separate schema on localhost. They cover concurrent attempts and publication, provider availability, canonical links and cleanup. The browser suite uses temporary accounts and Mailpit. It tests a failed refresh after sending, filters, blocked threads, reports, moderator access, mobile navigation and registration. The creator test also exercises a conflict between a guest draft and an existing member draft.

## Optional live check

Use only a public conversation you have permission to reuse.

```sh
TEST_CHAT='YOUR_PUBLIC_CHATGPT_OR_CLAUDE_SHARE_URL' node scripts/creator.mjs
```

The creator test uses a virtual authenticator, a temporary local account, generated media and the local inbox. Supply a public share you have permission to reuse. It exercises enrollment, sign-in, a backup passkey, revocation, publishing, video playback, author deletion, likes, follows, reply drafts through sign-in, nested discussions, guest access on touch and recovery. The normal smoke test expects a populated feed. The visibility test adds and removes a temporary record. Run these sequentially.

## Troubleshooting

- If the page stays blank, check `docker compose ps` and `docker compose logs --tail 50 web ssr`. Rebuild after switching branches.
- If a port is busy, stop the other local project using it. The tests rely on the default ports.
- If sign-in fails, use localhost consistently. Passkeys belong to the site where they were created. Check [Mailpit](http://localhost:8027) for development codes.
- If a seed insert conflicts with an existing handle, the transaction rolls back. Rename the conflicting local profile before retrying.

## Launch checks

The local Privacy and Terms pages use a fictional operator and contact. For a live deployment, set `HENSE_OPERATOR` (public operator name and country) and `HENSE_CONTACT` (monitored public email) in the server environment. Review the policies against your hosting, retention, privacy and moderation practices before publishing them.

Edit profile → Delete account requires a separate passkey verification. Deleting a member removes their posts and threads, keeps other members' replies under the nearest remaining ancestor elsewhere, and queues their files for daily cleanup. Moderators need to hand over their role first. Account recovery and deletion do not delete the original conversation at its provider.
