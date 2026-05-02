---
name: claude-rescue
description: Use when a task should be handed to Claude Code from Codex — for deeper architectural reasoning, a long-context refactor, a fresh implementation pass, or a second opinion on a stuck investigation. Forwards to the /claude:rescue slash command via the local companion script.
metadata:
  short-description: Delegate to Claude
---

# Claude Rescue

Use this skill to delegate a coding or investigation task to Claude Code from inside Codex.

## When to use

- the task would benefit from Claude's deeper reasoning or longer context window
- a fresh implementation pass on stuck work would help more than continuing in Codex
- the user wants a second opinion on a diagnosis or design

## How to invoke

The skill is a thin forwarder. Make ONE Bash call to the companion's `task` subcommand and return its stdout verbatim:

```bash
node "${CLAUDE_PLUGIN_CODEX_ROOT:-$HOME/workspace/tools/claude-plugin-codex}/scripts/claude-companion.mjs" task <user-request>
```

## Flag conventions

- `--write` lets Claude edit files (`--permission-mode bypassPermissions`).
- `--read-only` (default) keeps Claude in plan mode — investigation only.
- `--background` returns a job id immediately; check progress via `/claude:status`, read with `/claude:result`.
- `--model opus|sonnet|haiku|<id>` and `--effort low|medium|high|xhigh|max` pass through.
- `--resume` reuses the latest tracked Claude session for the cwd; `--fresh` forces a new session.

## Discipline

- Forward only. Do not paraphrase, summarize, or add commentary.
- If the user is asking a clear follow-up ("keep going", "apply the top fix", "dig deeper") and neither `--resume` nor `--fresh` is set, default to `--resume`.
- If the companion exits with an auth or install error, point the user at `/claude:setup`.
- See the bundled `claude-cli-runtime` skill for the full forwarder contract and the `claude-prompting` skill for prompt-shaping guidance.
