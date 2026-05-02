---
name: claude-prompting
description: Internal guidance for composing prompts when delegating to Claude Code from the Codex plugin
user-invocable: false
---

# Claude Prompting

Use this skill when the rescue agent or any `task` invocation needs to shape the user's request into a tighter prompt for Claude Code.

Prompt Claude like an operator. Anthropic's strongest signal is *structure*: XML tags for sections, explicit output contracts, and few-shot examples when the desired shape is non-obvious. Keep prompts compact and block-structured.

## Core rules

- Prefer one clear task per Claude run. Split unrelated asks into separate runs.
- Tell Claude what done looks like. Do not assume it will infer the desired end state.
- Use XML tags to mark sections (`<task>`, `<output_contract>`, `<grounding>`, etc.). Anthropic models track these reliably as structural anchors.
- Add explicit grounding rules for any task where unsupported guesses would hurt quality.
- Prefer better prompt contracts over raising effort or adding long natural-language explanations.

## Default prompt recipe

- `<task>`: the concrete job and the relevant repository or failure context.
- `<output_contract>`: exact shape, ordering, and brevity requirements.
- `<follow_through>`: what Claude should do by default instead of asking routine questions.
- `<verification>`: required for debugging, implementation, or risky fixes — describes how Claude should self-check.
- `<grounding>`: required for review, research, or anything that could drift into unsupported claims.

## When to add blocks

- Coding or debugging: add `<verification>` and `<missing_context_gating>` (when to stop and ask vs proceed).
- Review or adversarial review: add `<grounding>`, `<output_contract>`, and `<dig_deeper>`.
- Research or recommendation tasks: add `<research_mode>` and `<citation_rules>`.
- Write-capable rescue tasks: add `<action_safety>` so Claude stays narrow and avoids unrelated refactors.

## How to choose prompt shape

- Use the built-in `review` or `adversarial-review` slash commands when reviewing local git changes — those prompts already carry the review contract.
- Use `task` when the work is investigation, planning, research, or implementation and you need to control the prompt directly.
- Use `task --resume` for follow-up instructions on the same Claude thread. Send only the delta instruction; do not restate the whole prompt unless direction changed materially.

## Anthropic-specific levers

- **Extended thinking.** When `--effort high` or higher is used, Claude allocates a thinking budget. Frame complex tasks so the thinking has clear scope ("first, read X, Y, Z; then, decide A vs B; then, implement C").
- **Prompt caching.** Long, stable system prompts cache well. Variable user content goes last so the prefix stays cacheable across calls. The companion already places file context before per-request task text.
- **System vs user prompts.** Use `--append-system-prompt` (already wired by the companion) for invariant operator framing. Put the per-call request in the user message body.

## Working rules

- Prefer explicit prompt contracts over vague nudges.
- Use stable XML tag names that match `references/prompt-blocks.md`.
- Do not raise effort first. Tighten the prompt and verification rules before escalating.
- Ask Claude for brief, outcome-based progress updates only when the task is long-running or tool-heavy.
- Keep claims anchored to observed evidence. If something is a hypothesis, say so.

## Prompt assembly checklist

1. Define the exact task and scope in `<task>`.
2. Choose the smallest output contract that still makes the answer easy to use.
3. Decide whether Claude should keep going by default or stop for missing high-risk details.
4. Add verification, grounding, and safety tags only where the task needs them.
5. Remove redundant instructions before sending the prompt.

Reusable blocks live in [references/prompt-blocks.md](references/prompt-blocks.md). Concrete end-to-end templates live in [references/claude-prompt-recipes.md](references/claude-prompt-recipes.md). Common failure modes to avoid live in [references/claude-prompt-antipatterns.md](references/claude-prompt-antipatterns.md).
