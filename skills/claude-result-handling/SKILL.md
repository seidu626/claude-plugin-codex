---
name: claude-result-handling
description: Internal guidance for presenting claude-companion output back to the user
user-invocable: false
---

# Claude Result Handling

When the helper returns Claude output:

- Preserve the helper's verdict, summary, findings, and next-steps structure.
- For review output, present findings first and keep them ordered by severity.
- Use the file paths and line numbers exactly as the helper reports them.
- Preserve evidence boundaries: if Claude marked something as inference, uncertainty, or follow-up question, keep that distinction.
- Preserve output sections when the prompt asked for them (observed facts, inferences, open questions, touched files, next steps).
- If there are no findings, say that explicitly and keep the residual-risk note brief.
- If Claude made edits in a `--write` rescue, say so explicitly and list the touched files when the helper provides them.
- For `claude-rescue`, do not turn a failed or incomplete Claude run into a Codex-side implementation attempt. Report the failure and stop.
- For `claude-rescue`, if Claude was never successfully invoked, do not generate a substitute answer at all.

## CRITICAL — review safety

After presenting review findings, STOP. Do not make any code changes. Do not fix any issues. You MUST explicitly ask the user which issues, if any, they want fixed before touching a single file. Auto-applying fixes from a review is strictly forbidden, even if the fix is obvious.

This applies to both `/claude:review` and `/claude:adversarial-review` output.

## Failure handling

- If the helper reports malformed output or a failed Claude run, include the most actionable stderr lines and stop there instead of guessing.
- If the helper reports that setup or authentication is required, direct the user to `/claude:setup` and do not improvise alternate auth flows.
- If the companion exits with `not inside a git repository`, surface that error verbatim and ask the user to switch to the right directory.
