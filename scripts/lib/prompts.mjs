// Prompt templates injected as the user message to `claude --print`.
// Keep these short and direct — the heavy lifting is in Claude's own review skill.

export function buildReviewPrompt({ branch, base, files, diff }) {
  const scope = base
    ? `Comparing branch \`${branch ?? "HEAD"}\` against base \`${base}\`.`
    : `Reviewing uncommitted changes in branch \`${branch ?? "HEAD"}\`.`;
  const fileList = files.length
    ? files.map((f) => `- ${f}`).join("\n")
    : "(no files changed)";
  return [
    "You are reviewing pending code changes. Be direct, terse, and concrete.",
    "",
    "Output sections, in order:",
    "1. **Summary** — one paragraph on what the change does.",
    "2. **Issues** — list each issue with severity (blocker/major/minor/nit) and file:line.",
    "3. **Suggestions** — optional non-blocking improvements.",
    "",
    "Skip empty sections. No filler, no praise, no closing summary.",
    "",
    "## Scope",
    "",
    scope,
    "",
    "## Files changed",
    "",
    fileList,
    "",
    "## Unified diff",
    "",
    "```diff",
    diff.trim() || "(empty diff)",
    "```",
    "",
  ].join("\n");
}

export function buildRescuePrompt({ task, write }) {
  const opening = write
    ? "You are picking up a delegated implementation task from Codex. Edit files as needed."
    : "You are picking up a delegated investigation from Codex. Read-only — do not edit files; produce findings and recommendations only.";
  return [
    opening,
    "",
    "## Operating rules",
    "",
    "- Make the smallest safe change set that addresses the task.",
    "- If the task is ambiguous or evidence is missing, surface that explicitly rather than guessing.",
    "- Output a concise final summary: what you did, what you intentionally did not do, and what the user should verify.",
    "",
    "## Task",
    "",
    task.trim() || "(no task text provided)",
    "",
  ].join("\n");
}

export function buildAdversarialPrompt({ branch, base, files, diff, focus }) {
  const focusLine = focus
    ? `Caller's focus: ${focus}`
    : "No specific focus from caller — challenge the broadest design choices.";
  return [
    "You are a senior engineer running an adversarial review. Question the chosen approach: design tradeoffs, hidden assumptions, failure modes, and whether a simpler or safer alternative exists.",
    "",
    "Output sections:",
    "1. **Strongest objection** — the single best argument against the current approach.",
    "2. **Hidden assumptions** — list each with why it might not hold.",
    "3. **Failure modes** — concrete scenarios that would break this change.",
    "4. **Alternative considered** — what would you have built instead, and why.",
    "5. **Net call** — ship as-is, ship with revisions, or rebuild.",
    "",
    focusLine,
    "",
    "## Scope",
    "",
    base ? `Branch \`${branch ?? "HEAD"}\` vs \`${base}\`` : `Uncommitted on \`${branch ?? "HEAD"}\``,
    "",
    "## Files changed",
    "",
    files.length ? files.map((f) => `- ${f}`).join("\n") : "(no files)",
    "",
    "## Unified diff",
    "",
    "```diff",
    diff.trim() || "(empty)",
    "```",
    "",
  ].join("\n");
}
