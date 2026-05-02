---
description: Verify Claude Code CLI install and auth so Codex can delegate tasks to Claude
argument-hint: "[--json]"
allowed-tools: Bash
---

Run the companion's setup check and present the result.

```bash
node "${CLAUDE_PLUGIN_CODEX_ROOT:-$HOME/workspace/tools/claude-plugin-codex}/scripts/claude-companion.mjs" setup $ARGUMENTS
```

If the report shows `claude binary: MISSING` or `auth: MISSING`, surface the install/sign-in command from the report verbatim and stop. Otherwise confirm readiness and recommend `/claude:review` as the first command.
