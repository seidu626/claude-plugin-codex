---
description: Delegate a task (investigation or implementation) to Claude Code
argument-hint: "[--background|--wait] [--write|--read-only] [--model x] [--effort low|medium|high|xhigh|max] <what Claude should do>"
allowed-tools: Bash
---

Forward the user's rescue request to the companion's `task` subcommand. Return its stdout verbatim — do not paraphrase or wrap.

```bash
node "${CLAUDE_PLUGIN_CODEX_ROOT:-$HOME/workspace/tools/claude-plugin-codex}/scripts/claude-companion.mjs" task $ARGUMENTS
```

Operating rules:

- `--write` lets Claude edit files (mapped to `--permission-mode bypassPermissions` since the user explicitly delegated).
- `--read-only` (or no flag) keeps Claude in plan mode — investigation only.
- `--background` returns a job id immediately; check it with `/claude:status` and read the output with `/claude:result`.
- Do not call `/claude:review`, `/claude:status`, `/claude:result`, or `/claude:cancel` from inside this command. Forward only.
- If the companion exits with a setup error, point the user at `/claude:setup`.
