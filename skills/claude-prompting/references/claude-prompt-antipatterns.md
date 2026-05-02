# Claude prompt antipatterns

Common mistakes that produce sloppy or unsafe Claude output. Avoid these when shaping prompts inside the rescue agent.

## 1. Stacking every block

Every prompt block adds tokens and cognitive load. Pick the minimum set the task requires. A small fix needs `<task>`, `<action_safety>`, and `<verification>` — nothing more. A research question needs `<task>`, `<research_mode>`, and `<citation_rules>` — nothing more.

## 2. Vague "done" criterion

> Fix the bug.

Instead:

> Make the test `auth/login > expires session after idle` pass without changing the test or any other test's expectations.

The model performs much better when the success signal is concrete and externally checkable.

## 3. Asking for a summary at the end

> When you're done, write a summary of what you changed.

The summary is filler. Ask for a specific output contract instead — touched files, test outcomes, next steps. Fixed structure beats narrative recap.

## 4. Restating the prompt on every follow-up

When using `--resume`, send only the delta. Restating the whole task wastes tokens and risks the resumed session diverging from the original.

Bad:

> Continuing from earlier — the task was to fix the cookie name mismatch. Now run the integration tests.

Good:

> Run the integration tests and report which ones failed.

## 5. Asking Claude to "be careful" instead of constraining the action

> Be careful not to break anything else.

Cannot be enforced. Use `<action_safety>` instead — name the specific things not to touch.

## 6. Treating the system prompt as scratch space

The system prompt caches across calls. Do not put per-request information there. The companion already wires a stable operator framing into `--append-system-prompt`; the per-call task goes in the user message.

## 7. Auto-applying review fixes

Reviews surface findings. They do not authorize changes. After a `/claude:review`, ask the user which findings to act on. Auto-applying review fixes — even "obvious" ones — is forbidden by `claude-result-handling`.

## 8. Raising `--effort` to fix a sloppy prompt

`--effort xhigh` is not a substitute for a tighter prompt. If output quality is poor, the first lever is to:

1. Tighten `<output_contract>`.
2. Add `<verification>` or `<grounding>` if claims are drifting.
3. Strip unrelated instructions.

Only escalate effort when the prompt is already clean and the task is genuinely hard.

## 9. Mixing review and rescue in one prompt

> Review this code, and if you find issues, fix them.

Two different commands. Run `/claude:review` first, then either `/claude:rescue --write "fix the major findings"` or hand-pick. Mixing produces uneven output and bypasses the review-safety rule.

## 10. Ignoring the resume model

If the user is asking a follow-up ("dig deeper", "apply the top fix", "keep going"), the rescue agent should default to `--resume` so Claude has the prior context. Starting a fresh session for a follow-up wastes the previous thinking and forces the user to re-explain.
