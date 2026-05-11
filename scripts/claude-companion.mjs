#!/usr/bin/env node
// claude-companion — single CLI entry script dispatched by every /claude:* slash command.
// Mirrors the role of openai-codex/codex/scripts/codex-companion.mjs but inverted:
// each Codex slash command shells into this script, which wraps the local `claude` CLI.

import process from "node:process";
import { parseArgv } from "./lib/args.mjs";
import {
  detectClaude,
  detectAuth,
  buildClaudeArgs,
} from "./lib/claude-cli.mjs";
import {
  renderSetupReport,
  renderJson,
  renderJobsTable,
  renderJobDetail,
} from "./lib/render.mjs";
import { runForeground } from "./lib/process.mjs";
import { gitRepoRoot, gitBranch, gitDiff, gitChangedFiles } from "./lib/git.mjs";
import {
  buildReviewPrompt,
  buildRescuePrompt,
  buildAdversarialPrompt,
} from "./lib/prompts.mjs";
import { newJobId, newSessionId, listJobs, latestJob } from "./lib/state.mjs";
import {
  startBackgroundJob,
  cancelJob,
  finalResult,
  deriveStatus,
} from "./lib/job-control.mjs";

const VERSION = "0.1.0";

const SUBCOMMANDS = new Map([
  ["version", cmdVersion],
  ["setup", cmdSetup],
  ["review", cmdReview],
  ["adversarial-review", cmdAdversarial],
  ["task", cmdTask],
  ["task-resume-candidate", cmdResumeCandidate],
  ["status", cmdStatus],
  ["result", cmdResult],
  ["cancel", cmdCancel],
]);

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0) {
    printUsage();
    process.exit(2);
  }
  const sub = argv[0];
  const handler = SUBCOMMANDS.get(sub);
  if (!handler) {
    process.stderr.write(`Unknown subcommand: ${sub}\n`);
    printUsage();
    process.exit(2);
  }
  try {
    const code = await handler(argv.slice(1));
    process.exit(code ?? 0);
  } catch (err) {
    process.stderr.write(`claude-companion: ${err?.message ?? err}\n`);
    process.exit(1);
  }
}

function printUsage() {
  process.stderr.write(
    [
      `claude-companion ${VERSION}`,
      "",
      "Usage: claude-companion <subcommand> [options]",
      "",
      "Subcommands:",
      "  version                              Print companion version",
      "  setup [--json]                       Verify claude CLI install and auth",
      "  review [--base <ref>] [--model x]    Read-only review of pending changes",
      "         [--effort low|medium|high|xhigh|max] [--background|--wait]",
      "         [--resume|--fresh] [--print-args]",
      "  adversarial-review [--base <ref>]    Steerable challenge review (focus text after flags)",
      "         [--model x] [--effort x] [--background|--wait] [--print-args] [<focus...>]",
      "  task <text> [--write|--read-only]    Delegate a task to Claude",
      "         [--model x] [--effort x] [--background|--wait]",
      "         [--resume|--fresh] [--print-args]",
      "  task-resume-candidate [--json]       Latest resumable session id for the cwd",
      "  status [job-id] [--json]             Active and recent Claude jobs",
      "  result [job-id] [--json]             Final stored output for a finished job",
      "  cancel [job-id]                      Stop an active background job",
      "",
    ].join("\n"),
  );
}

function cmdVersion() {
  process.stdout.write(`claude-companion ${VERSION}\n`);
  return 0;
}

function cmdSetup(args) {
  const { flags } = parseArgv(args, { booleans: new Set(["json"]) });
  const claude = detectClaude();
  const auth = detectAuth();
  const ready = claude.ok && auth.ok;
  if (flags.json) {
    process.stdout.write(renderJson({ ready, claude, auth }) + "\n");
  } else {
    process.stdout.write(renderSetupReport({ claude, auth }) + "\n");
  }
  return ready ? 0 : 1;
}

// Write a one-line liveness notice to stderr before claude takes over the
// inherited stdio. Without this, callers that wrap us (Codex, CI, scripts)
// cannot distinguish "claude is bootstrapping" from "claude is wedged",
// because --print --output-format text emits nothing until the final
// assistant message. On a worktree with a full CLAUDE.md / .agent harness
// plus MCP servers, the cold-start gap is realistically 60-120s.
function printForegroundBanner(kind, cwd) {
  process.stderr.write(
    `[claude-companion] starting ${kind} in foreground (cwd: ${cwd}); ` +
      `first output may take 60-120s on tooled worktrees — ` +
      `use --background for liveness polling.\n`,
  );
}

// Resolve the session continuation choice for a slice that supports
// --resume / --fresh. Returns { sessionId, resumeId|null, kind: "new"|"resume" }.
function resolveSession({ flags, repoRoot }) {
  if (flags.resume) {
    const candidate = latestJob(repoRoot);
    if (candidate?.session_id) {
      return { sessionId: candidate.session_id, resumeId: candidate.session_id, kind: "resume" };
    }
    // Fall through to fresh if nothing to resume.
  }
  return { sessionId: newSessionId(), resumeId: null, kind: "new" };
}

async function cmdReview(args) {
  const { flags } = parseArgv(args, {
    booleans: new Set(["print-args", "background", "wait", "resume", "fresh"]),
    values: new Set(["base", "model", "effort"]),
  });
  if (flags.resume && flags.fresh) {
    process.stderr.write("review: --resume and --fresh are mutually exclusive\n");
    return 2;
  }
  const cwd = process.cwd();
  const root = gitRepoRoot(cwd);
  if (!root) {
    process.stderr.write("review: not inside a git repository\n");
    return 2;
  }
  const branch = gitBranch(root);
  const base = flags.base ?? null;
  const diffRes = gitDiff({ cwd: root, base });
  if (!diffRes.ok) {
    process.stderr.write(`review: ${diffRes.error}\n`);
    return 1;
  }
  if (!diffRes.diff.trim()) {
    process.stdout.write("No changes to review.\n");
    return 0;
  }
  const files = gitChangedFiles({ cwd: root, base });
  const prompt = buildReviewPrompt({ branch, base, files, diff: diffRes.diff });

  const claudeBin = process.env.CLAUDE_BIN || "claude";
  const session = resolveSession({ flags, repoRoot: root });
  const claudeArgs = buildClaudeArgs({
    prompt,
    model: flags.model,
    effort: flags.effort,
    sessionId: session.kind === "new" ? session.sessionId : undefined,
    resume: session.resumeId,
    appendSystemPrompt:
      "You are running as a non-interactive code reviewer invoked from Codex. Output only the review.",
  });

  if (flags["print-args"]) {
    process.stdout.write(JSON.stringify({ bin: claudeBin, args: claudeArgs }) + "\n");
    return 0;
  }

  if (flags.background) {
    const job = startBackgroundJob({
      repoRoot: root,
      job: {
        id: newJobId(),
        kind: "review",
        session_id: session.sessionId,
        resumed_from: session.resumeId,
        branch,
        base,
        started_at: new Date().toISOString(),
        ended_at: null,
      },
      claudeBin,
      claudeArgs,
    });
    process.stdout.write(
      `Started background review ${job.id} (pid ${job.pid}).\n` +
        `Check progress: claude-companion status ${job.id}\n` +
        `Fetch result:   claude-companion result ${job.id}\n` +
        `Cancel:         claude-companion cancel ${job.id}\n`,
    );
    return 0;
  }

  printForegroundBanner("review", root);
  const { code } = await runForeground(claudeBin, claudeArgs, { cwd: root });
  return code;
}

async function cmdAdversarial(args) {
  const { flags, rest } = parseArgv(args, {
    booleans: new Set(["print-args", "background", "wait", "resume", "fresh"]),
    values: new Set(["base", "model", "effort"]),
  });
  if (flags.resume && flags.fresh) {
    process.stderr.write("adversarial-review: --resume and --fresh are mutually exclusive\n");
    return 2;
  }
  const cwd = process.cwd();
  const root = gitRepoRoot(cwd);
  if (!root) {
    process.stderr.write("adversarial-review: not inside a git repository\n");
    return 2;
  }
  const branch = gitBranch(root);
  const base = flags.base ?? null;
  const diffRes = gitDiff({ cwd: root, base });
  if (!diffRes.ok) {
    process.stderr.write(`adversarial-review: ${diffRes.error}\n`);
    return 1;
  }
  if (!diffRes.diff.trim()) {
    process.stdout.write("No changes to review.\n");
    return 0;
  }
  const files = gitChangedFiles({ cwd: root, base });
  const focus = rest.join(" ").trim();
  const prompt = buildAdversarialPrompt({ branch, base, files, diff: diffRes.diff, focus });

  const claudeBin = process.env.CLAUDE_BIN || "claude";
  const session = resolveSession({ flags, repoRoot: root });
  const claudeArgs = buildClaudeArgs({
    prompt,
    model: flags.model,
    effort: flags.effort,
    sessionId: session.kind === "new" ? session.sessionId : undefined,
    resume: session.resumeId,
    appendSystemPrompt:
      "You are running an adversarial code reviewer invoked from Codex. Output the structured review only.",
  });

  if (flags["print-args"]) {
    process.stdout.write(JSON.stringify({ bin: claudeBin, args: claudeArgs }) + "\n");
    return 0;
  }

  if (flags.background) {
    const job = startBackgroundJob({
      repoRoot: root,
      job: {
        id: newJobId(),
        kind: "adversarial-review",
        session_id: session.sessionId,
        resumed_from: session.resumeId,
        branch,
        base,
        focus: focus || null,
        started_at: new Date().toISOString(),
        ended_at: null,
      },
      claudeBin,
      claudeArgs,
    });
    process.stdout.write(
      `Started background adversarial review ${job.id} (pid ${job.pid}).\n` +
        `Check progress: claude-companion status ${job.id}\n` +
        `Fetch result:   claude-companion result ${job.id}\n` +
        `Cancel:         claude-companion cancel ${job.id}\n`,
    );
    return 0;
  }

  printForegroundBanner("adversarial-review", root);
  const { code } = await runForeground(claudeBin, claudeArgs, { cwd: root });
  return code;
}

function cmdResumeCandidate(args) {
  const { flags } = parseArgv(args, { booleans: new Set(["json"]) });
  const cwd = process.cwd();
  const root = gitRepoRoot(cwd) ?? cwd;
  const job = latestJob(root);
  const out = {
    available: !!(job && job.session_id && job.status !== "cancelled"),
    job_id: job?.id ?? null,
    session_id: job?.session_id ?? null,
    kind: job?.kind ?? null,
    started_at: job?.started_at ?? null,
  };
  if (flags.json) {
    process.stdout.write(renderJson(out) + "\n");
  } else if (out.available) {
    process.stdout.write(`Resumable: ${out.session_id} (${out.kind} ${out.job_id})\n`);
  } else {
    process.stdout.write("No resumable Claude session for this repo.\n");
  }
  return 0;
}

async function cmdTask(args) {
  const { flags, rest } = parseArgv(args, {
    booleans: new Set(["print-args", "background", "wait", "write", "read-only", "resume", "fresh"]),
    values: new Set(["model", "effort"]),
  });
  if (flags.write && flags["read-only"]) {
    process.stderr.write("task: --write and --read-only are mutually exclusive\n");
    return 2;
  }
  if (flags.resume && flags.fresh) {
    process.stderr.write("task: --resume and --fresh are mutually exclusive\n");
    return 2;
  }
  const taskText = rest.join(" ").trim();
  if (!taskText) {
    process.stderr.write("task: no task text provided\n");
    return 2;
  }
  const cwd = process.cwd();
  const root = gitRepoRoot(cwd) ?? cwd;

  const writeMode = !!flags.write;
  const prompt = buildRescuePrompt({ task: taskText, write: writeMode });

  const claudeBin = process.env.CLAUDE_BIN || "claude";
  const session = resolveSession({ flags, repoRoot: root });
  // read-only → plan mode (Claude only proposes); write → bypassPermissions
  // (delegated work, user opted in). default (no flag) is read-only.
  const permissionMode = writeMode ? "bypassPermissions" : "plan";
  const claudeArgs = buildClaudeArgs({
    prompt,
    model: flags.model,
    effort: flags.effort,
    permissionMode,
    sessionId: session.kind === "new" ? session.sessionId : undefined,
    resume: session.resumeId,
    appendSystemPrompt:
      writeMode
        ? "You are running as a delegated worker invoked from Codex. Make the change directly. Surface only the final summary."
        : "You are running as a delegated investigator invoked from Codex. Produce findings only.",
  });

  if (flags["print-args"]) {
    process.stdout.write(JSON.stringify({ bin: claudeBin, args: claudeArgs }) + "\n");
    return 0;
  }

  if (flags.background) {
    const job = startBackgroundJob({
      repoRoot: root,
      job: {
        id: newJobId(),
        kind: writeMode ? "task-write" : "task-read",
        session_id: session.sessionId,
        resumed_from: session.resumeId,
        branch: gitBranch(root),
        base: null,
        started_at: new Date().toISOString(),
        ended_at: null,
        task_text: taskText,
      },
      claudeBin,
      claudeArgs,
    });
    process.stdout.write(
      `Started background task ${job.id} (pid ${job.pid}, ${permissionMode}).\n` +
        `Check progress: claude-companion status ${job.id}\n` +
        `Fetch result:   claude-companion result ${job.id}\n` +
        `Cancel:         claude-companion cancel ${job.id}\n`,
    );
    return 0;
  }

  printForegroundBanner(writeMode ? "task-write" : "task-read", root);
  const { code } = await runForeground(claudeBin, claudeArgs, { cwd: root });
  return code;
}

function cmdStatus(args) {
  const { flags, rest } = parseArgv(args, { booleans: new Set(["json", "all"]) });
  const cwd = process.cwd();
  const root = gitRepoRoot(cwd);
  if (!root) {
    process.stderr.write("status: not inside a git repository\n");
    return 2;
  }
  const targetId = rest[0];
  if (targetId) {
    const r = finalResult(root, targetId);
    if (!r) {
      process.stderr.write(`status: no job ${targetId}\n`);
      return 1;
    }
    if (flags.json) {
      process.stdout.write(renderJson(r) + "\n");
    } else {
      process.stdout.write(renderJobDetail(r) + "\n");
    }
    return 0;
  }
  const jobs = listJobs(root).map((j) => ({ ...j, derived_status: deriveStatus(root, j) }));
  if (flags.json) {
    process.stdout.write(renderJson(jobs) + "\n");
  } else {
    process.stdout.write(renderJobsTable(jobs) + "\n");
  }
  return 0;
}

function cmdResult(args) {
  const { flags, rest } = parseArgv(args, { booleans: new Set(["json"]) });
  const cwd = process.cwd();
  const root = gitRepoRoot(cwd);
  if (!root) {
    process.stderr.write("result: not inside a git repository\n");
    return 2;
  }
  const targetId = rest[0];
  let r;
  if (targetId) {
    r = finalResult(root, targetId);
  } else {
    const latest = latestJob(root);
    if (!latest) {
      process.stderr.write("result: no jobs found for this repo\n");
      return 1;
    }
    r = finalResult(root, latest.id);
  }
  if (!r) {
    process.stderr.write(`result: no job ${targetId ?? "(latest)"}\n`);
    return 1;
  }
  if (flags.json) {
    process.stdout.write(renderJson(r) + "\n");
    return 0;
  }
  // Human-readable: stdout verbatim, with a small footer.
  if (r.stdout) process.stdout.write(r.stdout);
  if (!r.stdout.endsWith("\n")) process.stdout.write("\n");
  process.stdout.write(
    `\n--- ${r.job.id} ${r.derived_status}` +
      (r.exit_code !== null ? ` (exit ${r.exit_code})` : "") +
      ` ---\n`,
  );
  if (r.job.session_id) {
    process.stdout.write(`Resume: claude --resume ${r.job.session_id}\n`);
  }
  return 0;
}

function cmdCancel(args) {
  const { rest } = parseArgv(args);
  const cwd = process.cwd();
  const root = gitRepoRoot(cwd);
  if (!root) {
    process.stderr.write("cancel: not inside a git repository\n");
    return 2;
  }
  const targetId = rest[0] ?? latestJob(root)?.id;
  if (!targetId) {
    process.stderr.write("cancel: no job to cancel\n");
    return 1;
  }
  const updated = cancelJob(root, targetId);
  if (!updated) {
    process.stderr.write(`cancel: no job ${targetId}\n`);
    return 1;
  }
  process.stdout.write(`Cancelled ${updated.id}.\n`);
  return 0;
}

main();
