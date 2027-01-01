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

1. The composer matches the pasted link against the [provider registry](providers.md) locally. The author can add text, up to three model tags and one attachment. The browser keeps a draft in this tab.
2. On publish, Go checks the session, provider path, parameters, models and media ownership. No provider request, embedded page or conversation copy is needed. A well-formed link may still be private, broken or unrelated.
3. Each member can publish five new posts in a rolling ten-minute window. Duplicate retries do not count. PostgreSQL saves the source and post together. A repeated path by the same author returns the existing post, including for previously known aliases. The member destination preserves the submitted query and fragment. New short links are never resolved for deduplication.
4. The feed and post page show one compact **Open chat** card. Guests and members get a local link by default. The single chat_access row controls guest access. Both the feed and redirect check it for guests. When disabled, guests can sign in to continue. Only member opens count toward activity. GET /original/{id} rechecks visibility, the stored destination and its match to the source before redirecting in a new tab without a referrer. Previously disabled links stay disabled. Remote changes never modify a post. Members can report misleading links.
5. Uploaded media goes through a separate service. Access checks run before file delivery. Local files stay under `storage/uploads`.

## Navigation and moderation

Explore finds people even if they have never posted. Select a tool to filter by provider. Search accepts a name, a handle with or without @, or words in a post. The phone tool row scrolls horizontally. Select its active chip to clear it.

Back reloads current permissions, then restores the discussion pages and scroll position. Search and tool filters work together. Guest replies need one final Send after sign-in. When two drafts share a parent, use Switch saved draft to see the other. Threads load 40 replies at a time. Notifications show the latest 50 direct replies and open the relevant branch. Share opens an editable X draft or copies the canonical hense.social post link. Those links require the public deployment.

Use the menu on another member’s profile or post to report or block. Manage blocked accounts on your own profile. Blocking also unfollows that person. Profile actions require both the stable profile ID and the displayed handle. A rename requires refreshing the page. A moderator sees Reports on their profile and can dismiss a report, remove a post or suspend an account. No real account is made a moderator automatically. The reviewer permission is the moderator flag on a user row in PostgreSQL. The moderation_log table retains decision IDs and times after a post is deleted.

### Local safeguards

- Email verification allows five guesses per code. Rolling ten-minute budgets allow five sends and fifteen checks per address. The visitor IP has ten times those limits. Production Caddy overwrites X-Hense-IP with its immediate peer. Only when that peer is in the published Cloudflare ranges does Hense use CF-Connecting-IP. Keep the ranges in reader/limits.go aligned with https://www.cloudflare.com/ips/ and keep the origin app bound to loopback.
- Daily cleanup prunes unused links older than a day and retries failed file removals.
- Uploads run one at a time in a separate container with no database credentials, external route or persistent storage.
- Opening someone else’s conversation records a member and day, with no post ID or transcript. After 14 complete days the following query counts returning readers for the previous two complete weeks.

```sql
SELECT count(*) FROM (
  SELECT member FROM reads
  WHERE day >= current_date - 14 AND day < current_date
  GROUP BY member
  HAVING min(day) < current_date - 7 AND max(day) >= current_date - 7
) returning_members;
```

The database tests create and drop a separate schema on localhost. They cover concurrent attempts and publication, link validation, duplicate posts and cleanup. The browser suite uses temporary accounts and Mailpit. It tests a failed refresh after sending, filters, blocked threads, reports, moderator access, mobile navigation and registration. The creator test also exercises a conflict between a guest draft and an existing member draft.

## Public links and discovery

The server supplies page titles, canonical URLs, Open Graph and X tags in the initial HTML. Public posts with captions, profiles and the homepage include JSON-LD. Search results and private feeds are marked noindex. The sitemap lists the homepage, Explore, public posts and active profiles, up to 50,000 URLs. Split it into multiple files before reaching that limit.

The /og/ routes render 1200 × 630 PNG images on demand with a 128-entry memory cache. Public post and profile visibility is checked before each lookup. Cards use initials and public captions, never the source URL. The renderer uses DM Sans weights 500 and 680 from public/dm.woff2 (see public/DM-Sans-LICENSE.txt). The embedded PNGs in reader/cards are exports of the public SVGs at 187 px for the logo, 590 px for the Hense icon and 360 px for providers. Bump the version in reader/share.go after changing the template.
