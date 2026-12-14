# Paginated release lookup (issue #54)

## Intent

`Version.getAllTags()` in `src/version.ts` reads only the first page of
`GET /repos/go-gremlins/gremlins/releases` (30 items by default). When there
are more than 30 releases, a semver range that matches only older releases
(for example `~0.2`) will fail with `Impossible to find version`. Version
lookup has to keep working however many releases there are.

## Goals

- `latest` or an empty version resolves with one request to `GET /releases/latest`.
- Semver ranges resolve against every release, on every page.
- Tests cover both paths, including their errors.

## Non-goals

- Exact versions (`v0.2.1`) keep using `GET /releases/tags/{tag}`. No change there.
- No prerelease support (today's behaviour skips prereleases, and so does `/releases/latest`).
- No change to `githubClient`, to `artifact.ts` or to the public API of `Version`.

## Constraints

- Uses the `@actions/http-client` already in place. No new dependency.
- The change stays inside `src/version.ts` and `__tests__/version.test.ts`.
  `Version` is only used from `artifact.ts`, through `getRaw()`.

## Approaches

1. **Chosen:** use `/releases/latest` for `latest`. For ranges, call
   `/releases?per_page=100` and follow `rel="next"` in the `Link` header
   until there are no more pages. Correct with any number of releases, and
   the loop is about 10 lines.
2. Use `per_page=100` without following `Link`. Smaller, but it only moves
   the limit from 30 releases to 100. Rejected.
3. Keep listing every release for `latest` too. Rejected: it makes several
   requests where one is enough.

## Design

- `latest` or `''`: `getJson<GitHubRelease>(RELEASES_URL + '/latest')`.
  A non-2xx status or a missing result throws `Cannot find Gremlins releases.`
  A `tag_name` that is not valid semver throws `Impossible to find latest release.`
- Ranges: start at `RELEASES_URL + '?per_page=100'`. Collect the `tag_name`
  values from each page, then read `res.headers.link` and go to the `next`
  URL if there is one. A non-2xx status on any page throws
  `Cannot find Gremlins releases.` After the last page,
  `semver.maxSatisfying(tags, range)` picks the version, or the code throws
  `Impossible to find version {range}`.

### Known semantic difference (accepted)

`/releases/latest` returns the release a maintainer marked as "Latest".
Today's code returns the highest semver tag. The two differ only if an older
release is marked Latest by hand. Today both give `v0.7.0`.

## Tests

- `latest` and `''` call `/releases/latest` and return its tag.
- `latest` with a 404 response, or with a tag that is not valid semver, throws.
- A range resolves to a release that is only on the second mocked page,
  which shows that `Link` is followed.
- A range throws when no page matches, and when a page returns a non-2xx status.
- The existing tests get their URLs updated (`?per_page=100`, `/latest`).

## Left to the builder

- How the `Link` header gets parsed (a small regex is enough).
