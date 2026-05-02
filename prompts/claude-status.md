---
description: Show active and recent Claude jobs for this repository
argument-hint: '[job-id] [--json] [--all]'
allowed-tools: Bash
---

```bash
node "${CLAUDE_PLUGIN_CODEX_ROOT:-$HOME/workspace/tools/claude-plugin-codex}/scripts/claude-companion.mjs" status $ARGUMENTS
```

If no job id is supplied, render the companion's table verbatim. If a job id is supplied, render the companion's full detail output verbatim — do not summarize.
