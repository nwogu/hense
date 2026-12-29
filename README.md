<p align="center"><img src="public/Hense-A-icon.svg" width="72" alt=""></p>

# Hense

[![MIT license](https://img.shields.io/badge/license-MIT-22845b)](LICENSE.md) [![Production](https://github.com/nwogu/hense/actions/workflows/production.yml/badge.svg?branch=main)](https://github.com/nwogu/hense/actions/workflows/production.yml)

**Discover what's possible with AI through the people using it.**

Hense is an open-source social platform where people share what they built, solved or learned with AI. Every post includes a public conversation link so you can see how they got there.

[Visit Hense](https://hense.social) · [Run locally](#run-locally) · [Contribute](CONTRIBUTING.md) · [Report a bug](https://github.com/nwogu/hense/issues/new/choose)

![Hense timeline showing a fictional Codex post about building a subtitle extension](docs/timeline.png)

Browse without an account. Sign in and tap a conversation card to open the chat in a new tab. Add a photo or video, tag the models you used and discuss the result in threaded replies. Like counts are public. The people who liked a post and follower counts stay private.

## Run locally

Use Docker with Compose v2, Go 1.27, Node.js 24.11+ with npm, Git, curl and OpenSSL. Start Docker first.

```sh
git clone https://github.com/nwogu/hense.git
cd hense
npm ci
npm run dev
npm run seed
```

Open [localhost:8097](http://localhost:8097). The demo includes three fictional posts and a reply thread. No cloud credentials or AI account are needed. To try sign-up, use an address like `reader@example.test` and get your code from [Mailpit](http://localhost:8027).

Run `npm run dev` again after code changes. Stop with `docker compose down`. See [local development](docs/development.md) for testing and troubleshooting.

## Find your way around

| I want to… | Start here |
| --- | --- |
| Make my first change | [Contributing](CONTRIBUTING.md) · [Good first issues](https://github.com/nwogu/hense/labels/good%20first%20issue) |
| Understand the Go backend and React frontend | [Architecture](docs/architecture.md) |
| Add or fix a conversation link format | [Providers and support status](docs/providers.md) |
| Run my own instance | [Self-hosting](docs/self-hosting.md) |
| Report a security issue privately | [Security policy](SECURITY.md) |

AI-assisted contributions are welcome. Read the [code of conduct](CODE_OF_CONDUCT.md) and [repository instructions](AGENTS.md).

## License and credits

Hense code is available under the [MIT License](LICENSE.md). The Hense name and logo identify the official service. Please use distinct branding for independent services and avoid implying endorsement.

Third-party notices cover [DM Sans](public/DM-Sans-LICENSE.txt), [Lucide](public/Lucide-LICENSE.txt), [Lobe Icons](public/LobeIcons-LICENSE.txt) and [models.dev](reader/models.LICENSE). Provider names and marks belong to their respective owners.
