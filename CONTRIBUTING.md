# Contributing to Hense

Pick a [good first issue](https://github.com/nwogu/hense/labels/good%20first%20issue) or report something you ran into. Small fixes can go straight to a pull request. For a new feature, provider or database change, open an issue first so we can agree on the scope.

## Make a change

1. Fork the repository, clone your fork and create a branch with `git switch -c fix/short-description`.
2. Follow the [local setup](README.md#run-locally) starting at `npm ci`. Use the demo feed for screenshots and tests.
3. Keep the change focused. Follow nearby code and reuse existing components. Add a regression test when fixing a bug. For chat links, read [the provider guide](docs/providers.md).
4. Rebuild with `npm run dev` and run the [checks](docs/development.md#checks). If a check cannot run, say which one and why. Use `gofmt` on changed Go files and `npx vp fmt --write path/to/file` for frontend formatting.
5. Push your branch and open a pull request against `main`. Describe the problem, the change and how you tested it. For UI work, include desktop and phone screenshots using fictional data.

Maintainers review changes and merge after **Verify Hense** passes. A merge to main starts production deployment. Keep database changes compatible with the previous release. Never include a real account, private conversation, email code, credential or production configuration.

## Using AI

Use whatever tools you like. Read the diff, test it and be ready to explain it. You can optionally link a public Hense post or conversation you have permission to share. Review every message for sensitive details first. A transcript is never required.

By contributing, you agree to share your contributions under the [project license](LICENSE.md). Follow the [code of conduct](CODE_OF_CONDUCT.md). Report vulnerabilities through [private reporting](SECURITY.md).
