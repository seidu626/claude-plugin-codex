import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { makeFakeClaude } from "./fake-claude-fixture.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const COMPANION = join(HERE, "..", "scripts", "claude-companion.mjs");

function makeRepo() {
  const repo = mkdtempSync(join(tmpdir(), "jobs-repo-"));
  spawnSync("git", ["init", "-q"], { cwd: repo });
  spawnSync("git", ["-C", repo, "config", "user.email", "t@t"]);
  spawnSync("git", ["-C", repo, "config", "user.name", "t"]);
  writeFileSync(join(repo, "a.txt"), "1\n");
  spawnSync("git", ["-C", repo, "add", "-A"]);
  spawnSync("git", ["-C", repo, "commit", "-q", "-m", "init"]);
  // Now create an unstaged change so review has something to send
  writeFileSync(join(repo, "a.txt"), "2\n");
  return repo;
}

function runCompanion(args, { cwd, env = {} } = {}) {
  return spawnSync(process.execPath, [COMPANION, ...args], {
    encoding: "utf8",
    cwd,
    env: { ...process.env, ...env },
  });
}

// Make a fake claude that prints a fixed reply, sleeps briefly, then exits 0.
function makeReplyingFakeClaude({ reply = "FAKE_REVIEW_OUTPUT", sleepMs = 200 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "fake-claude-"));
  const path = join(dir, "claude");
  const script = `#!/usr/bin/env node
const reply = ${JSON.stringify(reply)};
const sleep = ${sleepMs};
if (process.argv.includes("--version")) {
  process.stdout.write("9.9.9 (Claude Code)\\n");
  process.exit(0);
}
setTimeout(() => {
  process.stdout.write(reply + "\\n");
  process.exit(0);
}, sleep);
`;
  writeFileSync(path, script);
  spawnSync("chmod", ["+x", path]);
  return { dir, path };
}

function isolatedState() {
  const dir = mkdtempSync(join(tmpdir(), "claude-state-"));
  return { CLAUDE_PLUGIN_CODEX_STATE: dir, _dir: dir };
}

test("review --background returns immediately and registers a job; status sees it; result has the output", async () => {
  const repo = makeRepo();
  const fake = makeReplyingFakeClaude({ reply: "FAKE_REVIEW", sleepMs: 100 });
  const state = isolatedState();
  const env = {
    PATH: `${fake.dir}:${process.env.PATH}`,
    CLAUDE_BIN: fake.path,
    CLAUDE_PLUGIN_CODEX_STATE: state.CLAUDE_PLUGIN_CODEX_STATE,
  };

  const r = runCompanion(["review", "--background"], { cwd: repo, env });
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  const m = r.stdout.match(/Started background review (task-[0-9a-f]+)/);
  assert.ok(m, `no job id in stdout: ${r.stdout}`);
  const jobId = m[1];

  // Status should list the job
  const s1 = runCompanion(["status", "--json"], { cwd: repo, env });
  assert.equal(s1.status, 0);
  const jobs = JSON.parse(s1.stdout);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].id, jobId);
  assert.match(jobs[0].kind, /^review$/);

  // Wait for the fake claude to exit and write the sentinel
  for (let i = 0; i < 40; i++) {
    await sleep(50);
    const j = JSON.parse(runCompanion(["status", "--json"], { cwd: repo, env }).stdout);
    if (j[0]?.derived_status === "done") break;
  }

  const final = runCompanion(["status", "--json"], { cwd: repo, env });
  const finalJobs = JSON.parse(final.stdout);
  assert.equal(finalJobs[0].derived_status, "done");

  // Result should contain the fake reply
  const res = runCompanion(["result"], { cwd: repo, env });
  assert.equal(res.status, 0, `stderr: ${res.stderr}`);
  assert.match(res.stdout, /FAKE_REVIEW/);
  assert.match(res.stdout, /done \(exit 0\)/);
});

test("cancel marks an active job cancelled", async () => {
  const repo = makeRepo();
  const fake = makeReplyingFakeClaude({ reply: "SHOULD_BE_INTERRUPTED", sleepMs: 5_000 });
  const state = isolatedState();
  const env = {
    PATH: `${fake.dir}:${process.env.PATH}`,
    CLAUDE_BIN: fake.path,
    CLAUDE_PLUGIN_CODEX_STATE: state.CLAUDE_PLUGIN_CODEX_STATE,
  };

  const r = runCompanion(["review", "--background"], { cwd: repo, env });
  assert.equal(r.status, 0);
  const jobId = r.stdout.match(/(task-[0-9a-f]+)/)[1];

  // Give the supervisor a moment to actually spawn claude
  await sleep(150);

  const c = runCompanion(["cancel", jobId], { cwd: repo, env });
  assert.equal(c.status, 0);
  assert.match(c.stdout, /Cancelled task-/);

  const s = runCompanion(["status", "--json"], { cwd: repo, env });
  const j = JSON.parse(s.stdout);
  assert.equal(j[0].derived_status, "cancelled");
});

test("status with no jobs shows the empty message", () => {
  const repo = makeRepo();
  const state = isolatedState();
  const env = { CLAUDE_PLUGIN_CODEX_STATE: state.CLAUDE_PLUGIN_CODEX_STATE };
  const r = runCompanion(["status"], { cwd: repo, env });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /No Claude jobs recorded/);
});

test("result without an arg falls back to the latest job", async () => {
  const repo = makeRepo();
  const fake = makeReplyingFakeClaude({ reply: "LATEST_RESULT", sleepMs: 50 });
  const state = isolatedState();
  const env = {
    PATH: `${fake.dir}:${process.env.PATH}`,
    CLAUDE_BIN: fake.path,
    CLAUDE_PLUGIN_CODEX_STATE: state.CLAUDE_PLUGIN_CODEX_STATE,
  };

  runCompanion(["review", "--background"], { cwd: repo, env });
  // wait for completion
  for (let i = 0; i < 40; i++) {
    await sleep(50);
    const j = JSON.parse(runCompanion(["status", "--json"], { cwd: repo, env }).stdout);
    if (j[0]?.derived_status === "done") break;
  }
  const r = runCompanion(["result"], { cwd: repo, env });
  assert.match(r.stdout, /LATEST_RESULT/);
});
