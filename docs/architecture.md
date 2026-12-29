# How Hense works

Hense uses Laravel for Go, PostgreSQL and React with Inertia. The Go server handles access and data. A Node service renders the first page as HTML. React handles later interactions.

| Area | Start here |
| --- | --- |
| Routes and middleware | [bootstrap](../bootstrap) |
| Account, passkeys and email | [auth.go](../reader/auth.go), [mail.go](../reader/mail.go) |
| Feed and original links | [feed.go](../reader/feed.go), [Feed.tsx](../resources/js/pages/Feed.tsx) |
| Composer and publishing | [Actions.tsx](../resources/js/Actions.tsx), [publish.go](../reader/publish.go) |
| Threads and profile cards | [Social.tsx](../resources/js/Social.tsx) |
| Upload processing | [cmd/media](../cmd/media) |
| Schema and migrations | [database/migrations](../database/migrations) |

## From a pasted link to a post

1. The composer waits for typing to stop. Go validates the URL and sends only the public path to an isolated browser. The browser uses a restricted outbound proxy.
2. After verification, the server saves a temporary preview for that account. The exact link must still match when the author publishes.
3. Publishing checks access again and saves the fixed excerpt. Links to the same conversation count as one post per author. [Provider details](providers.md)
4. Guests receive public text and previews. Signed-in clicks on `/original/{id}` check visibility and availability before redirecting. A confirmed unavailable source hides its excerpt and link while keeping the post.
5. Uploaded media goes through a separate service. Access checks run before file delivery. Local files stay under `storage/uploads`.

## Navigation and moderation

Explore finds people even if they have never posted. Select a tool to filter by provider. Search accepts a name, a handle with or without @, or words in a post or prompt. The phone tool row scrolls horizontally. Select its active chip to clear it.

Back reloads current permissions, then restores the open preview, discussion pages and scroll position. Search and tool filters work together. Guest replies need one final Send after sign-in. When two drafts share a parent, use Switch saved draft to see the other. Threads load 40 replies at a time. Notifications show the latest 50 direct replies and open the relevant branch. Share opens an editable X draft or copies the canonical hense.social post link. Those links require the public deployment.

Use the menu on another member’s profile or post to report or block. Manage blocked accounts on your own profile. Blocking also unfollows that person. Profile actions require both the stable profile ID and the displayed handle. A rename requires refreshing the page. A moderator sees Reports on their profile and can dismiss a report, remove a post or suspend an account. No real account is made a moderator automatically. The reviewer permission is the moderator flag on a user row in PostgreSQL. The moderation_log table retains decision IDs and times after a post is deleted.

### Local safeguards

- Email verification allows five guesses per code. Rolling ten-minute budgets allow five sends and fifteen checks per address. The visitor IP has ten times those limits. Production Caddy overwrites X-Hense-IP with its immediate peer. Only when that peer is in the published Cloudflare ranges does Hense use CF-Connecting-IP. Keep the ranges in reader/limits.go aligned with https://www.cloudflare.com/ips/ and keep the origin app bound to loopback.
- The scheduler claims one overdue source each minute. It prioritizes viewed links after 24 hours. Uncertain checks retry after one hour, four hours and then daily. A confirmed loss hides the imported preview and URL, keeping the post and discussion. Restoring access shows the saved preview. Existing short links join their canonical group on successful verification. Daily cleanup prunes unused links older than a day and retries failed file removals.
- The browser is sandboxed. The local Docker profile in scripts/chromium.json adapts the [Moby default profile](https://github.com/moby/profiles/blob/main/seccomp/default.json) to permit clone, setns and unshare for Chromium. See scripts/chromium.LICENSE. Browser traffic uses a separate HTTPS tunnel restricted to provider hosts. Page downloads have a 32 MiB browser budget. The inspector handles two jobs at once. Uploads run one at a time in a separate container with no database credentials, external route or persistent storage.
- Opening someone else’s conversation records a member and day, with no post ID or transcript. Guest opens are a daily total. After 14 complete days the following query counts returning readers for the previous two complete weeks.

```sql
SELECT count(*) FROM (
  SELECT member FROM reads
  WHERE day >= current_date - 14 AND day < current_date
  GROUP BY member
  HAVING min(day) < current_date - 7 AND max(day) >= current_date - 7
) returning_members;
```

The database tests create and drop a separate schema on localhost. They cover concurrent attempts and publication, provider availability, canonical links and cleanup. The browser suite uses temporary accounts and Mailpit. It tests a failed refresh after sending, filters, blocked threads, reports, moderator access, mobile navigation and registration. The creator test also exercises a conflict between a guest draft and an existing member draft.

## Public links and discovery

The server supplies page titles, canonical URLs, Open Graph and X tags in the initial HTML. Public posts with captions, profiles and the homepage include JSON-LD. Search results and private feeds are marked noindex. The sitemap lists the homepage, Explore, public posts and active profiles, up to 50,000 URLs. Split it into multiple files before reaching that limit.

The /og/ routes render 1200 × 630 PNG images on demand with a 128-entry memory cache. Public post and profile visibility is checked before each lookup. Cards use initials and public captions, never the source URL. The renderer uses DM Sans weights 500 and 680 from public/dm.woff2 (see public/DM-Sans-LICENSE.txt). The embedded PNGs in reader/cards are exports of the public SVGs at 187 px for the logo, 590 px for the Hense icon and 360 px for providers. Bump the version in reader/share.go after changing the template.
