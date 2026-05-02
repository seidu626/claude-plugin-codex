---
description: Show the final stored output of a Claude job
argument-hint: '[job-id] [--json]'
---

```bash
node "${CLAUDE_PLUGIN_CODEX_ROOT:-$HOME/workspace/tools/claude-plugin-codex}/scripts/claude-companion.mjs" result {{args}}
```

Return the companion's stdout verbatim. Do not paraphrase. If the job is still running, the companion will surface a partial result and footer; pass that through unchanged.
