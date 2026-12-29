# Public chat links

Every post needs a supported HTTPS share URL. The composer detects the provider and suggests models. The server independently checks the URL format when publishing and again before redirecting a member. Hense never opens the provider page or reads its contents. A matching URL does not prove a chat exists or is public.

| Provider | Recognized paths |
| --- | --- |
| ChatGPT and Codex | chatgpt.com/share/… and chatgpt.com/s/cx_… |
| Claude and Grok | claude.ai/share/… and grok.com/share/… |
| Gemini | gemini.google.com/share/…, share.gemini.google/… and g.co/gemini/share/… |
| Perplexity | www.perplexity.ai/search/… and /session/… |
| Cursor and v0 | cursor.com/s/… and v0.app or v0.dev chat paths |
| Lovable, Replit and Bolt | lovable.dev/projects/…, replit.com/@user/project and bolt.new/~/… |

For project links, authors must check that visitors can see the conversation. A running app alone is insufficient. Invitation and live session links do not qualify.

## Adding a format

1. Add a narrow host and path pattern in [providers.json](../reader/providers.json). Use syntax shared by Go, JavaScript and PostgreSQL. Do not accept arbitrary hosts, credentials or private sessions.
2. Add synthetic positive and negative examples to [providers_test.go](../reader/providers_test.go). Check both the composer and redirect, including query strings and fragments. Keep sensitive and redirect parameter rules in [private-params.txt](../reader/private-params.txt).
3. Add a licensed icon and attribution, optional model suggestions and any Explore filter. Rebuild and run [the checks](development.md#checks).

## Model tags

After pasting a supported link, select an optional suggestion or choose More models. Search by model name across providers. Choose up to three tags or click a selected tag to remove it. Hense does not infer a model from a chat URL.

The composer loads a local list once the link matches a supported format. The server validates selections against that same list. To update it, run `npm run models:refresh` followed by `npm run dev`. This is a manual refresh. The script reads the [models.dev chat catalog](https://models.dev/api.json?type=chat), filters for text models from selected providers, removes duplicate names and preserves older tag labels for drafts. The catalog license is in reader/models.LICENSE. No drafts or chat URLs go to models.dev.
