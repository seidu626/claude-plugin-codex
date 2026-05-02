---
name: claude-cli-runtime
description: Internal helper contract for calling the claude-companion runtime from Codex
user-invocable: false
---

# Claude Runtime

Use this skill only inside the `claude-rescue` Codex agent or the `/claude:rescue` slash command. It is the contract for shelling into the local `claude-companion` script.

Primary helper:
- `node "${CLAUDE_PLUGIN_CODEX_ROOT:-$HOME/workspace/tools/claude-plugin-codex}/scripts/claude-companion.mjs" task "<raw arguments>"`

## Execution rules

- The rescue agent is a forwarder, not an orchestrator. Its only job is to invoke `task` once and return that stdout unchanged.
- Prefer the helper over hand-rolled `git`, direct `claude` CLI strings, or any other Bash activity.
- Do not call `setup`, `review`, `adversarial-review`, `status`, `result`, or `cancel` from the rescue agent.
- Use `task` for every rescue request, including investigation, planning, research, and explicit fix requests.
- You may use the `claude-prompting` skill to rewrite the user's request into a tighter Claude prompt before the single `task` call.
- That prompt drafting is the only Codex-side work allowed. Do not inspect the repo, solve the task yourself, or add independent analysis outside the forwarded prompt text.

## Flag forwarding

- `--background`, `--wait` are Codex-side execution control. Strip them before forming the natural-language task text; pass them through to `task` as runtime flags.
- `--model`: passed straight through. Friendly aliases (`opus`, `sonnet`, `haiku`) are resolved by the companion; you do not need to expand them.
- `--effort`: accepted values are `low`, `medium`, `high`, `xhigh`, `max`.
- `--write` / `--read-only`: pass through. Default (no flag) is `--read-only` (plan mode); `--write` enables edits via `--permission-mode bypassPermissions`.
- `--resume`: companion resolves the latest tracked session for the cwd and adds `claude --resume <session-id>`. Strip `--resume` from the task text.
- `--fresh`: forces a new session; strip from the task text.

## Default policy for ambiguous follow-ups

If the user's request sounds like a follow-up ("keep going", "resume", "apply the top fix", "dig deeper") and neither `--resume` nor `--fresh` is set, you may add `--resume` so the same Claude session continues. Otherwise prefer fresh runs.

## Default mode for rescue

Default to `--write` for rescue handoffs unless the user explicitly asks for read-only behavior or only wants review/diagnosis/research without edits. This mirrors the Codex plugin's `codex:rescue` default.

## Safety rules

- Preserve the user's task text as-is apart from stripping routing flags.
- Do not inspect the repository, read files, grep, monitor progress, poll status, fetch results, cancel jobs, summarize output, or do any follow-up work of your own.
- Return the stdout of the `task` command exactly as-is.
- If the Bash call fails or `claude` cannot be invoked, return nothing or surface the companion's error. Do not improvise an answer.
