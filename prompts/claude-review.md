---
description: Read-only Claude Code review of the current diff (or branch vs base)
argument-hint: "[--base <ref>] [--model opus|sonnet|haiku|<id>] [--effort low|medium|high|xhigh|max] [--background|--wait] [--resume|--fresh]"
---

Run a Claude review on the current pending changes via the companion. Forward the user's flags verbatim; do not paraphrase or transform the output.

```bash
node "${CLAUDE_PLUGIN_CODEX_ROOT:-$HOME/workspace/tools/claude-plugin-codex}/scripts/claude-companion.mjs" review {{args}}
```

Operating rules:

- This command is read-only. It runs Claude in `--print` mode without `--permission-mode acceptEdits`.
- If the companion prints `No changes to review.`, surface that and stop — do not invent suggestions.
- Return Claude's output verbatim. Do not paraphrase, re-rank, or summarize.
- If the companion exits non-zero with an auth or install error, point the user at `/claude:setup`.
