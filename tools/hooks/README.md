# Enforcement hooks

Hooks that run inside an agent session. They are wired in the committed
`.claude/settings.json`, so they switch on by themselves in every session of this repo. A rule
that kept being broken in prose moves here (task-cycle, «Enforcement hooks»).

Severity, dates and the reason each one exists: [`docs/ci-guardrails.md`](../../docs/ci-guardrails.md)
§6. Exact predicates, carve-outs and tier numbers: the header and constants of the hook file.

## Kill switches

- `BBM_HOOKS_DISABLE=1` turns off the whole stack; every hook honours it.
- `BBM_DISPATCH_GUARD_DISABLE=1` turns off `dispatch-guard.mjs` alone.
- `.claude/lead-budget-override` in the main checkout lifts the lead's context tiers. Its first
  line must be the owner's reason. Only the owner creates or removes it.

## The hooks

| Hook                                | Event and matcher                      | What it does                                                                                                                                                                    | What it leaves alone                                                                          |
| ----------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `session-flag-writer.mjs`           | SessionStart, UserPromptSubmit         | records which sessions are live in `.claude/parallel-sessions.flag.json`                                                                                                        | —                                                                                             |
| `worktree-path-guard.mjs`           | PreToolUse, edits (Codex: shell too)   | **BLOCK** a write out of a worktree into the shared checkout or into another registered worktree                                                                                | a session of the shared checkout; its own worktree; paths outside the repo                    |
| `dispatch-guard.mjs`                | PreToolUse, `Agent` and edits          | **WARN** once per session on three edits in a row in the shared tree; **WARN** on a brief that stages output instead of applying it                                             | a worktree session; a brief with `STAGED: irreversible`, `conflicting` or `owner-preapproval` |
| `agent-model-guard.mjs`             | PreToolUse `Agent`                     | **BLOCK** a dispatch with no explicit `model`, or with Fable                                                                                                                    | `subagent_type: "fork"`                                                                       |
| `lead-context-budget.mjs`           | PreToolUse `Agent`                     | **WARN** the lead at the soft tier, **BLOCK** a new dispatch at the hard one                                                                                                    | calls from a subagent; a closeout dispatch (`bbm-reviewer`)                                   |
| `subagent-context-budget.mjs`       | PreToolUse, every tool                 | inside a subagent: a ROTATE directive at the soft tier, **BLOCK** at the hard one                                                                                               | the lead; plain git inspect, add, commit and push; the checkpoint file                        |
| `context-budget.mjs`                | UserPromptSubmit                       | tells the operator that the session is long; never blocks                                                                                                                       | an unreadable transcript                                                                      |
| `askuserquestion-context-guard.mjs` | PreToolUse `AskUserQuestion`           | **BLOCK** a question the owner cannot answer from its own text: a bare `#N` in a short question, or an unanswered one asked again without being expanded                        | a first ask; a question of 120 characters or more; an answered one                            |
| `secret-echo-guard.mjs`             | PreToolUse `Bash`                      | **BLOCK** a command that prints a secret: reading a secret file, echoing a secret variable, dumping a resolved environment, also inside `ssh`, `docker exec`, `sudo`, `bash -c` | `*.example`; output redirected to a file; assignment to a variable; a search pattern          |
| `screenshot-path-guard.mjs`         | PreToolUse, browser screenshot and PDF | **BLOCK** a target inside a repo tree                                                                                                                                           | `.playwright-mcp/`, `test-results/`, `playwright-report/`; paths outside the repo             |

`tools/gh/session-bootstrap.mjs` is wired beside them on SessionStart with the `startup`
matcher. It is not a guard: it prints a snapshot of git, PRs and the board (2 KB at most) once,
when a session starts, and always exits 0.

## Codex

`.codex/hooks.json` wires the compatible hooks; `shared.mjs` normalizes Codex payloads
(`apply_patch`, `spawn_agent`, shell, `request_user_input`) before a guard sees them. What maps
and what deliberately does not: `tools/codex/hook-coverage.json`. The context tiers are not
enforced there, because Codex exposes no stable token count. After a change to
`.codex/hooks.json`, inspect and trust the hooks again in `/hooks`. Setup:
[`docs/codex-agent-mode.md`](../../docs/codex-agent-mode.md).

## Engineering contract

- **Fail-open.** Any internal error exits 0. Only a recognized violation blocks.
- **A WARN grants nothing.** It prints `systemMessage` and never returns `permissionDecision`,
  which would pre-authorize the very call it flags.
- **Pure decisions.** The decision functions are exported apart from `main()` and tested in
  `tests/unit/hooks-*.spec.ts`.
- **Repo root** comes from `git rev-parse --git-common-dir`: a hook runs in the session's cwd,
  while its state belongs to the main checkout.
- **State** (`.claude/parallel-sessions.flag.json`, `.claude/*-guard-state/`) is git-ignored and
  safe to delete at any time.
- **`tools/hooks/*.mjs` stay LF** (`.gitattributes`): a shebang with CRLF breaks the test imports
  on Windows.

**Known limit.** A session counts as live by its transcript's modification time. A lead that
waits more than 10 minutes for a subagent stops counting, so the guards stay silent rather than
noisy.
