---
description: Cancel a running Claude background job
argument-hint: '[job-id]'
allowed-tools: Bash
---

```bash
node "${CLAUDE_PLUGIN_CODEX_ROOT:-$HOME/workspace/tools/claude-plugin-codex}/scripts/claude-companion.mjs" cancel $ARGUMENTS
```

If the user did not supply a job id, the companion targets the most recent job for this repo. Surface the companion's output verbatim. Do not retry.
