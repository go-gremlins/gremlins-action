# Fail the step on a thrown non-Error value (#68)

## Intent

`run()` in `src/main.ts` calls `core.setFailed` only when the caught value is
an `Error`. A thrown string or any other non-Error value is swallowed and the
step passes, so users get a green check on a run that never happened.

## Goals / non-goals

- Goal: every value caught by `run()` fails the step.
- Non-goal: changing the message for `Error` values (still `error.message`).

## Approaches

- **Stringify the fallback (picked):** `core.setFailed(error instanceof Error
  ? error.message : String(error))`. One line, as the issue suggests.
- Wrap the value in an `Error`, or log it separately: more code, same
  annotation for the user.

## Design

- Test first in `__tests__/main.test.ts` (none exists): `vi.mock` `Context`
  to throw a plain string, import `main`, assert `core.setFailed` got that
  string; a second case keeps an `Error` reporting its message.
- `src/main.ts`: the one-line fallback above.
- Rebuild and commit `dist/`.
- No user docs: no input, output or default changes.
