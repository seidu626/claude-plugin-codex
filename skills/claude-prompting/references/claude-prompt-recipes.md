# Claude prompt recipes

End-to-end templates for the most common rescue and review shapes.

## Recipe 1 — investigate a failing test (read-only)

```xml
<task>
Test `tests/auth/login.test.ts > expires session after idle` started failing on `main` at commit abc123. The CI log says "Expected 401, got 200." Find the cause without editing files.
</task>

<output_contract>
1. Root cause — one paragraph, citing file:line.
2. Confirming evidence — three bullets max.
3. Suggested fix shape (do not write code yet).
</output_contract>

<grounding>
Cite file:line for every factual claim about the codebase. Mark hypotheses explicitly.
</grounding>

<follow_through>
If you can verify the cause by reading two files, do so. If it would require running the test, surface that and stop.
</follow_through>
```

## Recipe 2 — small bounded fix (`--write`)

```xml
<task>
Fix the bug identified in the previous run: the session middleware reads `req.cookies.session` but writes `req.cookies.sid`. Make read and write agree on `sid`. Update tests that depended on the old name.
</task>

<output_contract>
- One-line summary of the change.
- List of files touched with brief reason for each.
- Test status: which test commands you ran and their outcome.
</output_contract>

<action_safety>
Do not refactor the middleware module beyond the rename. Do not migrate other cookie names. Do not change the test runner or its config.
</action_safety>

<verification>
Run the affected test file. Surface the result. If anything else turns red, stop and report.
</verification>
```

## Recipe 3 — adversarial design review

```xml
<task>
Pressure-test the new caching layer in `src/cache/lru.ts`. The diff is in this prompt under "Unified diff." Challenge whether the chosen LRU eviction policy is right for the access pattern in `src/api/handlers/*`.
</task>

<output_contract>
1. **Strongest objection** — one paragraph.
2. **Hidden assumptions** — list each.
3. **Failure modes** — concrete scenarios.
4. **Alternative considered** — what would you build instead, and why.
5. **Net call** — ship-as-is, ship-with-revisions, or rebuild.
</output_contract>

<dig_deeper>
The author already considered TTL and size limits. Do not restate those points. Look for what they missed.
</dig_deeper>

<grounding>
Cite file:line for any claim about the existing handlers' access pattern.
</grounding>
```

## Recipe 4 — research and recommend (no implementation)

```xml
<task>
Survey our background-job system to understand how retries are currently handled, then recommend whether to adopt a queue with first-class idempotency keys. The relevant code is under `src/jobs/`.
</task>

<research_mode>
Do not modify code. Produce a recommendation backed by what exists today.
</research_mode>

<output_contract>
1. **Current state** — a short tour with file:line citations.
2. **Tradeoffs** — what we gain, what we give up.
3. **Recommendation** — a single sentence with the load-bearing reason.
4. **Open questions** — bullets, only the ones a human must answer.
</output_contract>

<citation_rules>
Every claim about current behavior must cite a file. External claims must cite a source.
</citation_rules>
```

## Recipe 5 — resume a previous thread

For follow-up prompts on the same session, send only the delta. The companion's `--resume` flag wires Claude back to the prior session id; do not restate the original task.

```text
Apply the top fix you identified in the previous run, then run the test you specified. Stop after that.
```
