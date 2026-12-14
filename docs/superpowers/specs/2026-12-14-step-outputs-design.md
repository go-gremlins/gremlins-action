# Expose Gremlins results as step outputs (#6)

## Intent

Today the results of a run only appear in the log; using them in a later step
(PR comment, badge, custom rule, dashboard) means adding `--output` and parsing
the JSON. Gremlins 0.8.0 added `unleash --ci-output <file>`, which appends the
results as `key=value` lines, the `$GITHUB_OUTPUT` format. The action passes it
so Gremlins writes the step outputs itself. Ships in v2.1.0 alongside
Gremlins 0.9.0.

## Goals

- Pass `--ci-output "$GITHUB_OUTPUT"` when the resolved Gremlins version is
  0.8.0 or newer and `GITHUB_OUTPUT` is set.
- Declare the outputs in `action.yaml` and document them, with the minimum
  Gremlins version of each key.

## Non-goals

- Parsing anything, or touching the user's `--output`, `.gremlins.yaml` or
  `GREMLINS_*` env vars.
- A job summary or PR comment (can build on these outputs later).
- Changing exit-code handling.

## Approaches

1. **`--ci-output "$GITHUB_OUTPUT"`** (picked): Gremlins owns the keys; new
   keys need no action release.
2. Add our own `--output` in `RUNNER_TEMP` and parse the JSON: dropped, the
   flag overrides an `output` the user set in config or env, and the action
   cannot reliably find the config Gremlins would use.

## Keys

| Key | Since |
|---|---|
| `test-efficacy`, `mutations-coverage`, `mutants-total`, `mutants-killed`, `mutants-lived`, `mutants-not-covered`, `mutants-not-viable` | 0.8.0 |
| `mutants-timed-out`, `mutants-run-timed-out`, `mutants-errored`, `mutants-flaky`, `mutants-skipped`, `mutants-runnable` | 0.9.0 |
| `report` (absolute path, only when `--output` is set) | 0.8.0 |

On 0.8.0, `mutants-total` leaves out not-covered mutants (fixed in 0.9.0 by
go-gremlins/gremlins#490, where the per-status keys add up to it).

## Design

- `main.ts`: build one `Version` from the inputs and pass it to `Artifact`
  (its constructor already accepts one) and to `Gremlins`.
- `gremlins.ts`: if `semver.gte(await version.getRaw(), '0.8.0')` and
  `process.env.GITHUB_OUTPUT` is set, insert `--ci-output "<path>"` before the
  user's `args`, so a `--ci-output` the user passes still wins (last flag
  wins). Otherwise log one `core.info` line saying outputs are not set and
  why, and run as today.
- Gremlins writes the file before checking thresholds, so outputs are set when
  a threshold fails the run. On a build error, failing baseline or no mutants
  in scope, no outputs are set and Gremlins' own error stands.
- `action.yaml`: an `outputs:` block with the 14 keys; descriptions name the
  minimum version where it is not 0.8.0. The list is documentation only.
- Before release, confirm in the actions/runner source that a node action's
  undeclared outputs still reach later steps, so a new Gremlins key never
  breaks the action.

## Tests (first)

- `gremlins.test.ts`: version >= 0.8.0 with `GITHUB_OUTPUT` set passes the
  flag before the args; version < 0.8.0 omits it and logs; `GITHUB_OUTPUT`
  unset omits it; a path with spaces is quoted.
- `test.yml`: the `latest` job checks `test-efficacy` and a 0.9.0 key
  (`mutants-runnable`) are set; the v0.7.0 job checks `test-efficacy` is
  empty; the threshold-failure job checks outputs are set despite the failure.

## Docs

`README.md` gets an outputs section with the table above, a usage example and
the 0.8.0 `mutants-total` caveat. A matching PR on go-gremlins/gremlins updates
`docs/docs/usage/ci/github-action.md`, linked from this repo's PR.

## Left to the builder

Wording of the log line and output descriptions; exact shape of the workflow
assertions.
