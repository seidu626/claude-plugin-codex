import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const COMPANION = join(HERE, "..", "scripts", "claude-companion.mjs");

function runCompanion(args, env = {}, cwd) {
  return spawnSync(process.execPath, [COMPANION, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
    cwd,
  });
}

function makeCleanTmpDir() {
  return mkdtempSync(join(tmpdir(), "task-tmp-"));
}

test("task with no text exits 2 with usage", () => {
  const r = runCompanion(["task"]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /no task text provided/);
});

test("task --write and --read-only conflict", () => {
  const r = runCompanion(["task", "--write", "--read-only", "do a thing"]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /mutually exclusive/);
});

test("task --print-args defaults to plan permission mode (read-only)", () => {
  const dir = makeCleanTmpDir();
  const r = runCompanion(["task", "--print-args", "investigate the failing test"], {}, dir);
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  const parsed = JSON.parse(r.stdout);
  const i = parsed.args.indexOf("--permission-mode");
  assert.notEqual(i, -1);
  assert.equal(parsed.args[i + 1], "plan");
  // The prompt body is the last arg — ensure the task text is present
  const prompt = parsed.args[parsed.args.length - 1];
  assert.match(prompt, /investigate the failing test/);
  assert.match(prompt, /investigation from Codex/);
});

test("task --write maps to bypassPermissions and a write-mode prompt", () => {
  const dir = makeCleanTmpDir();
  const r = runCompanion(["task", "--write", "--print-args", "fix the auth bug"], {}, dir);
  assert.equal(r.status, 0);
  const parsed = JSON.parse(r.stdout);
  const i = parsed.args.indexOf("--permission-mode");
  assert.equal(parsed.args[i + 1], "bypassPermissions");
  const prompt = parsed.args[parsed.args.length - 1];
  assert.match(prompt, /fix the auth bug/);
  assert.match(prompt, /implementation task/);
});

test("task foreground prints a stderr liveness banner before exec", () => {
  const repo = mkdtempSync(join(tmpdir(), "task-fg-"));
  spawnSync("git", ["init", "-q"], { cwd: repo });
  const fakeDir = mkdtempSync(join(tmpdir(), "fake-claude-"));
  const fakePath = join(fakeDir, "claude");
  writeFileSync(fakePath, "#!/usr/bin/env node\nprocess.exit(0);\n");
  chmodSync(fakePath, 0o755);
  const r = runCompanion(
    ["task", "--write", "do the thing"],
    { CLAUDE_BIN: fakePath, PATH: `${fakeDir}:${process.env.PATH}` },
    repo,
  );
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  assert.match(r.stderr, /\[claude-companion\] starting task-write in foreground/);
  assert.match(r.stderr, /use --background for liveness polling/);
});

test("task --background does NOT print the foreground banner", () => {
  const repo = mkdtempSync(join(tmpdir(), "task-bg-"));
  spawnSync("git", ["init", "-q"], { cwd: repo });
  const fakeDir = mkdtempSync(join(tmpdir(), "fake-claude-"));
  const fakePath = join(fakeDir, "claude");
  writeFileSync(fakePath, "#!/usr/bin/env node\nprocess.exit(0);\n");
  chmodSync(fakePath, 0o755);
  const stateDir = mkdtempSync(join(tmpdir(), "claude-state-"));
  const r = runCompanion(
    ["task", "--background", "do the thing"],
    { CLAUDE_BIN: fakePath, PATH: `${fakeDir}:${process.env.PATH}`, CLAUDE_PLUGIN_CODEX_STATE: stateDir },
    repo,
  );
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  assert.doesNotMatch(r.stderr, /\[claude-companion\] starting/);
});

test("task forwards --model and --effort and a stable session id", () => {
  const dir = makeCleanTmpDir();
  const r = runCompanion(
    ["task", "--model", "haiku", "--effort", "high", "--print-args", "summarize the diff"],
    {},
    dir,
  );
  assert.equal(r.status, 0);
  const parsed = JSON.parse(r.stdout);
  const mi = parsed.args.indexOf("--model");
  assert.equal(parsed.args[mi + 1], "claude-haiku-4-5-20251001");
  const ei = parsed.args.indexOf("--effort");
  assert.equal(parsed.args[ei + 1], "high");
  const si = parsed.args.indexOf("--session-id");
  assert.match(parsed.args[si + 1], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
