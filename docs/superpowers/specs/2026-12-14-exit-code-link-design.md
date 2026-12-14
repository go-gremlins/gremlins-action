# Link Gremlins' exit code reference on failure (#69)

## Intent

Gremlins 0.9.0 brings exit codes 10 to 20 and 130 (thresholds, `--fail-on`,
`--mutant`, no verdict, `--diff` matched no file, interrupted). The step
annotation is the first thing users see, and `@actions/exec`'s bare
`failed with exit code N` does not tell them what the code means.

## Goals

- When `gremlins unleash` exits non-zero, fail the step with the code and a
  link to https://gremlins.dev/latest/usage/commands/unleash/#exit-codes.
- Keep failing on every non-zero code, as today.

## Non-goals

- No per-code text in the action. Linking the docs means a new Gremlins
  code needs no new action release.
- No gating on the Gremlins version. The link does no harm on old releases,
  which already used codes 10 and 11.
- No README or gremlins.dev change. The README already links the reference.

## Approaches

- **Chosen:** pass `ignoreReturnCode: true` to `exec`, check the returned
  code, and throw our own `Error` with the code and the link. `main.ts`
  already turns that error into `core.setFailed`.
- Catch `exec`'s error and parse the code from its message: rejected,
  because it couples to `@actions/exec`'s wording.
- Map codes to messages in the action: rejected by the issue.

## Design

- `src/gremlins.ts`: the exec options always include `ignoreReturnCode: true`.
  A non-zero code throws
  `Gremlins exited with code N, see https://gremlins.dev/latest/usage/commands/unleash/#exit-codes`.
- `__tests__/gremlins.test.ts`: a non-zero code rejects with that message,
  code 0 resolves, and the existing option expectations gain the flag.
- Rebuild and commit `dist/`.
