---
description: Steerable Claude review that challenges the design choices, not just the code details
argument-hint: "[--base <ref>] [--model x] [--effort x] [--background|--wait] [--resume|--fresh] [<focus text>]"
allowed-tools: Bash
---

Run an adversarial Claude review on the current pending changes via the companion. Free text after the flags becomes the focus area for the challenge.

```bash
node "${CLAUDE_PLUGIN_CODEX_ROOT:-$HOME/workspace/tools/claude-plugin-codex}/scripts/claude-companion.mjs" adversarial-review $ARGUMENTS
```

Operating rules:

- Read-only. Do not run any other commands.
- Forward Claude's output verbatim. Do not soften or re-rank objections.
- Free text after flags is the caller's focus area; the companion already wires it into the prompt.
- If `No changes to review.` appears, surface that and stop.
