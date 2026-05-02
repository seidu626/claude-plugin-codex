import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

const HERE = dirname(fileURLToPath(import.meta.url));
const COMPANION = join(HERE, "..", "scripts", "claude-companion.mjs");

function makeRepoWithDiff() {
  const repo = mkdtempSync(join(tmpdir(), "adv-repo-"));
  spawnSync("git", ["init", "-q"], { cwd: repo });
  spawnSync("git", ["-C", repo, "config", "user.email", "t@t"]);
  spawnSync("git", ["-C", repo, "config", "user.name", "t"]);
  writeFileSync(join(repo, "src.js"), "function add(a,b){return a+b;}\n");
  spawnSync("git", ["-C", repo, "add", "-A"]);
  spawnSync("git", ["-C", repo, "commit", "-q", "-m", "init"]);
  writeFileSync(join(repo, "src.js"), "function add(a,b){return a+b+1;}\n");
  return repo;
}

function runCompanion(args, { cwd, env = {} } = {}) {
  return spawnSync(process.execPath, [COMPANION, ...args], {
    encoding: "utf8",
    cwd,
    env: { ...process.env, ...env },
  });
}

test("adversarial-review prompt includes focus text and adversarial framing", () => {
  const repo = makeRepoWithDiff();
  const r = runCompanion(
    ["adversarial-review", "--print-args", "challenge the choice of mutating the function"],
    { cwd: repo },
  );
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  const parsed = JSON.parse(r.stdout);
  const prompt = parsed.args[parsed.args.length - 1];
  assert.match(prompt, /adversarial review/i);
  assert.match(prompt, /challenge the choice of mutating the function/);
  assert.match(prompt, /Strongest objection/);
});

test("adversarial-review without focus text uses the no-focus framing", () => {
  const repo = makeRepoWithDiff();
  const r = runCompanion(["adversarial-review", "--print-args"], { cwd: repo });
  assert.equal(r.status, 0);
  const parsed = JSON.parse(r.stdout);
  const prompt = parsed.args[parsed.args.length - 1];
  assert.match(prompt, /No specific focus from caller/);
});

test("task-resume-candidate reports unavailable when no jobs exist", () => {
  const dir = mkdtempSync(join(tmpdir(), "rc-"));
  spawnSync("git", ["init", "-q"], { cwd: dir });
  const stateDir = mkdtempSync(join(tmpdir(), "claude-state-"));
  const r = runCompanion(["task-resume-candidate", "--json"], {
    cwd: dir,
    env: { CLAUDE_PLUGIN_CODEX_STATE: stateDir },
  });
  assert.equal(r.status, 0);
  const parsed = JSON.parse(r.stdout);
  assert.equal(parsed.available, false);
  assert.equal(parsed.session_id, null);
});

test("review --resume reuses the latest session id", async () => {
  const repo = makeRepoWithDiff();
  const stateDir = mkdtempSync(join(tmpdir(), "claude-state-"));
  // Make a fake claude that exits immediately (we never actually run it; we just inspect args)
  const fakeDir = mkdtempSync(join(tmpdir(), "fake-claude-"));
  const fakePath = join(fakeDir, "claude");
  writeFileSync(fakePath, `#!/usr/bin/env node\nprocess.exit(0);\n`);
  spawnSync("chmod", ["+x", fakePath]);

  const env = {
    PATH: `${fakeDir}:${process.env.PATH}`,
    CLAUDE_BIN: fakePath,
    CLAUDE_PLUGIN_CODEX_STATE: stateDir,
  };

  // First background review — creates a job with a session id we'll inspect.
  const first = runCompanion(["review", "--background"], { cwd: repo, env });
  assert.equal(first.status, 0, `stderr: ${first.stderr}`);
  // Wait briefly so the state file is fully written.
  await sleep(150);

  const candidate = runCompanion(["task-resume-candidate", "--json"], { cwd: repo, env });
  assert.equal(candidate.status, 0);
  const parsedC = JSON.parse(candidate.stdout);
  assert.equal(parsedC.available, true);
  const expectedSession = parsedC.session_id;
  assert.match(expectedSession, /^[0-9a-f-]{36}$/);

  // Now run review --resume --print-args and confirm --resume <expectedSession> is in the args
  const second = runCompanion(["review", "--resume", "--print-args"], { cwd: repo, env });
  assert.equal(second.status, 0, `stderr: ${second.stderr}`);
  const parsed2 = JSON.parse(second.stdout);
  const ri = parsed2.args.indexOf("--resume");
  assert.notEqual(ri, -1, `--resume not in args: ${JSON.stringify(parsed2.args)}`);
  assert.equal(parsed2.args[ri + 1], expectedSession);
  // When resuming we must NOT also pass --session-id (claude rejects setting it on resume)
  assert.equal(parsed2.args.indexOf("--session-id"), -1);
});

test("review --resume + --fresh is rejected", () => {
  const repo = makeRepoWithDiff();
  const r = runCompanion(["review", "--resume", "--fresh"], { cwd: repo });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /mutually exclusive/);
});

test("task --resume falls back to fresh when no candidate exists", () => {
  const dir = mkdtempSync(join(tmpdir(), "task-resume-empty-"));
  spawnSync("git", ["init", "-q"], { cwd: dir });
  const stateDir = mkdtempSync(join(tmpdir(), "claude-state-"));
  const r = runCompanion(
    ["task", "--resume", "--print-args", "do the thing"],
    { cwd: dir, env: { CLAUDE_PLUGIN_CODEX_STATE: stateDir } },
  );
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  const parsed = JSON.parse(r.stdout);
  // No previous session → companion uses a new sessionId, no --resume in args.
  assert.equal(parsed.args.indexOf("--resume"), -1);
  const si = parsed.args.indexOf("--session-id");
  assert.notEqual(si, -1);
});
