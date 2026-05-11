# claude-plugin-codex

Use Claude Code from inside Codex for code reviews and delegated tasks. Mirror of OpenAI's [`codex@openai-codex`](https://github.com/openai/codex-plugin-cc) plugin, inverted: that plugin lets Claude users call Codex; this one lets Codex users call Claude.

## Slash commands

| Command | Purpose |
|---|---|
| `/claude:setup` | Verify the Claude Code CLI is installed and authenticated |
| `/claude:review` | Read-only review of the current diff |
| `/claude:adversarial-review` | Steerable challenge review (free text after flags = focus) |
| `/claude:rescue` | Delegate a task; default read-only, `--write` for edit-capable |
| `/claude:status` | List active and recent jobs (or detail for one job id) |
| `/claude:result` | Final stored output for a finished job (latest by default) |
| `/claude:cancel` | Stop an active background job |

## Requirements

- **Anthropic credentials.** Either `ANTHROPIC_API_KEY` in your environment, or a logged-in `~/.claude/.credentials.json` from running `claude login`.
- **Claude Code CLI** version 2.1 or later: `npm install -g @anthropic-ai/claude-code`.
- **Node.js 18.18 or later** (for the companion script).
- **bash** on `PATH` (the background-job supervisor is a one-liner shell wrapper).

## Install

```bash
git clone <this-repo> ~/workspace/tools/claude-plugin-codex
cd ~/workspace/tools/claude-plugin-codex
bash install.sh
```

The installer registers this checkout as an enabled local Codex plugin and
also symlinks the command surface for direct use:

- `prompts/*.md` → `~/.codex/prompts/` (slash commands)
- `skills/<name>/` → `~/.codex/skills/<name>` (the rescue skill's agent metadata lives at `skills/claude-rescue/agents/openai.yaml` per the codex-security plugin convention)
- local marketplace entry → `~/.codex/.tmp/local-marketplaces/claude-plugin-codex/`
- plugin cache entry → `~/.codex/plugins/cache/claude-plugin-codex-local/claude-plugin-codex/<version>/`
- enabled config entry → `[plugins."claude-plugin-codex@claude-plugin-codex-local"]`

Set `CLAUDE_PLUGIN_CODEX_ROOT` in your shell rc so the dispatched bash blocks find the companion script:

```bash
export CLAUDE_PLUGIN_CODEX_ROOT="$HOME/workspace/tools/claude-plugin-codex"
```

To uninstall: `bash install.sh --uninstall` removes symlinks the plugin owns; manually-edited files in `~/.codex/` are left untouched.

## First run

Inside Codex:

```text
/claude:setup
```

Expected:

```text
claude binary: OK (2.1.126)
auth: OK (oauth) — oauth credentials at /home/you/.claude/.credentials.json

Ready. Try: /claude:review
```

If either check fails, the report tells you the install or login command to run.

## Typical flows

### Review before shipping

```text
/claude:review
/claude:review --base main
/claude:review --background
```

`--background` returns immediately with a job id; check `/claude:status` and read with `/claude:result`.

### Hand a problem to Claude

```text
/claude:rescue investigate why the build is failing in CI
/claude:rescue --write fix the auth cookie name mismatch
/claude:rescue --background --write redesign the cache layer for the new access pattern
```

Default is read-only (Claude runs in plan mode). `--write` allows file edits via `--permission-mode bypassPermissions`.

### Pressure-test a design

```text
/claude:adversarial-review --base main challenge whether the chosen retry policy is right for the new traffic shape
/claude:adversarial-review --background look for race conditions in the new locking code
```

### Long-running work

```text
/claude:rescue --background --write "refactor the auth module to use the new session shape"
/claude:status
/claude:result
```

> **Foreground bootstrap silence is normal.** In `--print` text mode, claude emits nothing until the final assistant message. On a worktree with a full `CLAUDE.md` / `.agent` harness plus MCP servers, the cold-start gap before first output is realistically 60–120s. The companion prints one stderr banner (`[claude-companion] starting … in foreground …`) before handing stdio to claude so callers (Codex, CI, scripts) can distinguish bootstrap from a wedge. If you cannot tolerate that silent window, use `--background` and poll `/claude:status`.

### Continue the same Claude thread

```text
/claude:rescue --resume apply the top finding from the previous run
/claude:rescue --resume keep going
```

`--resume` reuses the latest tracked Claude session for the current repo. `--fresh` forces a new session even when a recent one exists.

## Flag mapping (Codex side → Claude CLI)

| Codex-side flag | Maps to |
|---|---|
| `--model opus\|sonnet\|haiku\|<id>` | `--model claude-opus-4-7\|claude-sonnet-4-6\|claude-haiku-4-5-20251001\|<id>` |
| `--effort low\|medium\|high\|xhigh\|max` | `--effort <same>` (Claude exposes this directly) |
| `--write` (rescue) | `--permission-mode bypassPermissions` |
| `--read-only` (rescue, default) | `--permission-mode plan` |
| `--background` | detached `bash -c` wrapper, state files in `~/.codex/state/claude-companion/` |
| `--resume` | `--resume <session-id>` (resolved from the latest tracked job for the cwd) |
| `--fresh` | force a new `--session-id <uuid>` |

## Architecture

Single Node entry script at `scripts/claude-companion.mjs` is dispatched by every slash command. Each subcommand spawns the local `claude` CLI in `--print` mode. State for each job lives at:

```
~/.codex/state/claude-companion/<sha1(repo-root)[:12]>/
  <job-id>.json       — recorded job state
  <job-id>.stdout     — claude's stdout
  <job-id>.stderr     — claude's stderr
  <job-id>.exitcode   — sentinel written when claude exits
```

Background jobs are supervised by an inline `bash -c` wrapper that captures the exit code into the sentinel file, so `status` and `result` derive completion status without polling claude or running a long-lived broker. The Anthropic SDK is not invoked directly.

Override the state root with `CLAUDE_PLUGIN_CODEX_STATE`. Override the claude binary with `CLAUDE_BIN`.

## Layout

```
.
├── README.md                                 — this file
├── LICENSE                                   — MIT
├── install.sh                                — symlink installer
├── package.json                              — npm test entry
├── prompts/                                  — Codex slash commands
│   ├── claude-setup.md
│   ├── claude-review.md
│   ├── claude-adversarial-review.md
│   ├── claude-rescue.md
│   ├── claude-status.md
│   ├── claude-result.md
│   └── claude-cancel.md
├── .codex-plugin/
│   └── plugin.json                           — Codex marketplace metadata
├── scripts/
│   ├── claude-companion.mjs                  — single CLI entry
│   └── lib/
│       ├── args.mjs                          — argv parser
│       ├── claude-cli.mjs                    — claude binary detection + arg builder
│       ├── git.mjs                           — diff / changed files / branch
│       ├── job-control.mjs                   — start, cancel, derive status
│       ├── process.mjs                       — spawn helpers (sync, foreground, detached)
│       ├── prompts.mjs                       — review / adversarial / rescue templates
│       ├── render.mjs                        — table + report formatting
│       └── state.mjs                         — state files + job ids + session ids
├── skills/
│   ├── claude-rescue/
│   │   ├── SKILL.md                          — user-facing rescue skill ($claude-rescue)
│   │   └── agents/openai.yaml                — Codex agent metadata for implicit invocation
│   ├── claude-cli-runtime/SKILL.md           — internal helper contract
│   ├── claude-result-handling/SKILL.md       — output presentation rules
│   └── claude-prompting/
│       ├── SKILL.md                          — Anthropic prompting style
│       └── references/
│           ├── prompt-blocks.md              — reusable XML blocks
│           ├── claude-prompt-recipes.md      — end-to-end templates
│           └── claude-prompt-antipatterns.md — common mistakes
└── tests/                                    — node:test, 25 tests
```

## Tests

```bash
npm test
```

Runs all `tests/*.test.mjs` with the native node:test runner. Each test isolates state via `CLAUDE_PLUGIN_CODEX_STATE` and uses a `fake-claude` fixture so no real Anthropic calls happen during CI.

## FAQ

### Do I need a separate Claude account from my Codex login?

No. The plugin uses the local `claude` CLI, so whatever credentials Claude is configured with (OAuth via `claude login`, an API key in `~/.claude/.credentials.json`, or `ANTHROPIC_API_KEY` in the environment) are what the plugin will use.

### Will it use the same Claude config I already have?

Yes. The companion shells out to your local `claude` binary, so `~/.claude/settings.json` and any project-level `.claude/settings.json` apply as usual.

### Does the plugin run a separate Claude process / daemon?

No. There is no broker daemon. Each slash command spawns one `claude --print` invocation. Background jobs run as detached processes wrapped in a small `bash -c` so the exit code can be captured.

### Does this hit my Anthropic usage limits?

Yes. Every `/claude:review`, `/claude:adversarial-review`, and `/claude:rescue` call is a real Anthropic API request. Long-running rescues with `--effort high`/`xhigh`/`max` can be expensive. Treat it like any other Claude session.

### Can I keep using a custom API endpoint or proxy?

Yes. Whatever your `claude` CLI is configured to talk to, the plugin will use. There is no extra config.

### Does this work with Codex on Windows?

Untested. The companion uses `bash` for the background-job supervisor, so a POSIX shell is required. WSL should work; native PowerShell will not until the supervisor is rewritten in Node.

## Status

**v0.1 — slices 1–8 shipped.** Tests: 25/25 passing.

Mirrored from the openai-codex plugin's surface; the only Codex command not mirrored is the optional `Stop` review-gate hook, which has been deferred because Codex hooks are advisory-only and cannot block a stop the way Claude Code's `Stop` hook can.

Format compliance verified against `~/.codex/prompts/chrome.md` (slash command format: `{{args}}` placeholder, `description:` + `argument-hint:` frontmatter, no `allowed-tools:`) and the `codex-security` plugin (`.codex-plugin/plugin.json` at the plugin root, skills with their agent yaml inside the skill directory).

## License

MIT. See [LICENSE](./LICENSE).
