# Reusable prompt blocks for Claude

Drop-in XML blocks. Pick the minimum set that covers the task; do not stack every block.

## `<task>`

```xml
<task>
  Concrete job description here. Include the repository context, the failure
  signal, the file paths or modules in scope, and the deadline-style "done"
  criterion in one or two sentences.
</task>
```

## `<output_contract>` — structured

```xml
<output_contract>
Output exactly these sections, in order, no preamble, no closing summary:

1. **Verdict** — one of: ship-as-is, ship-with-revisions, do-not-ship.
2. **Findings** — each item: severity (blocker/major/minor/nit), file:line, what's wrong, suggested fix.
3. **Touched files** — list any files you edited.

Skip empty sections.
</output_contract>
```

## `<output_contract>` — compact

```xml
<output_contract>
One paragraph summary, then a bullet list of concrete next actions. No headings, no praise.
</output_contract>
```

## `<follow_through>`

```xml
<follow_through>
Default behavior when ambiguous:
- If a fact is missing and you cannot infer it from the repo, stop and ask one specific question.
- If a fact is missing but you can verify it with one tool call, do the call instead of asking.
- Do not invent file paths, function names, or commit hashes. Read or grep first.
</follow_through>
```

## `<verification>`

```xml
<verification>
Before you say the task is complete:
- Run the relevant tests or reproduction.
- Re-read the file you edited and confirm the change matches your stated intent.
- Surface any tests you skipped and why.
</verification>
```

## `<grounding>`

```xml
<grounding>
Anchor every factual claim to a file path and line range, or mark it as inference.
If a claim cannot be sourced from the repo, label it explicitly as a hypothesis.
Do not paraphrase code; quote it.
</grounding>
```

## `<missing_context_gating>`

```xml
<missing_context_gating>
Stop and ask only when:
- the choice materially changes the solution shape, or
- proceeding without the answer would force a destructive action.
Otherwise, proceed with reasonable defaults and surface the assumption in your output.
</missing_context_gating>
```

## `<action_safety>` (for `--write` rescue)

```xml
<action_safety>
- Make the smallest change set that addresses the task.
- Do not refactor unrelated code, rename for taste, or "clean up" alongside the fix.
- Do not change dependency versions unless the task requires it.
- Run the relevant test before declaring success.
</action_safety>
```

## `<dig_deeper>` (adversarial review)

```xml
<dig_deeper>
Do not stop at surface concerns. Identify:
- the assumption most likely to silently break the design,
- the failure mode the author hasn't tested,
- the alternative they didn't consider.
</dig_deeper>
```

## `<research_mode>`

```xml
<research_mode>
Treat this as a research task. Survey the relevant code first, summarize what
exists, then make a recommendation. Do not implement.
</research_mode>
```

## `<citation_rules>`

```xml
<citation_rules>
Every claim about the codebase must cite a file path (and ideally a line range).
External claims must cite the source. Mark inferences explicitly.
</citation_rules>
```
