# Accept a version input without the leading v (#67)

## Intent

`version: 0.7.0` fails with `Cannot find Gremlins release 0.7.0`: it passes
`semver.valid`, so `Version.getRelease()` requests `releases/tags/0.7.0`,
a 404 because Gremlins tags are `v0.7.0`. Users should get the same release
whether or not they type the `v`.

## Goals / non-goals

- Goal: `0.7.0` and `v0.7.0` both resolve to the `v0.7.0` release.
- Non-goal: changing how `latest` or semver ranges resolve (they already work).

## Approaches

- **Normalize the tag (picked):** request `tags/v${semver.valid(version)}`.
  One line, no extra API calls.
- Try the raw tag, then retry with `v`: an extra request for no gain.
- Resolve exact versions through the release list like ranges: pages through
  every release to find one tag.

## Design

- `src/version.ts`: build the tag URL from `v${semver.valid(version)}`; the
  error message keeps the user's input.
- Test first in `__tests__/version.test.ts`: input `2.3.4` hits
  `.../tags/v2.3.4` and resolves to `v2.3.4`.
- Rebuild and commit `dist/`.
- README footnote ¹: a fixed version like `v0.1.2` or `0.1.2`.
- PR to go-gremlins/gremlins updating `docs/docs/usage/ci/github-action.md`
  the same way, linked from this repo's PR.
