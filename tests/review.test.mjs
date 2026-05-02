import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const COMPANION = join(HERE, "..", "scripts", "claude-companion.mjs");

function makeRepo({ files = {}, modify = {} } = {}) {
  const repo = mkdtempSync(join(tmpdir(), "review-repo-"));
  spawnSync("git", ["init", "-q"], { cwd: repo });
  spawnSync("git", ["-C", repo, "config", "user.email", "t@t"]);
  spawnSync("git", ["-C", repo, "config", "user.name", "t"]);
  for (const [path, content] of Object.entries(files)) {
    const full = join(repo, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  spawnSync("git", ["-C", repo, "add", "-A"]);
  spawnSync("git", ["-C", repo, "commit", "-q", "-m", "init"]);
  for (const [path, content] of Object.entries(modify)) {
    const full = join(repo, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return repo;
}

function runCompanion(args, { cwd, env = {} } = {}) {
  return spawnSync(process.execPath, [COMPANION, ...args], {
    encoding: "utf8",
    cwd,
    env: { ...process.env, ...env },
  });
}

test("review reports 'No changes to review.' on a clean repo", () => {
  const repo = makeRepo({ files: { "a.txt": "hello\n" } });
  const r = runCompanion(["review"], { cwd: repo });
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  assert.match(r.stdout, /No changes to review/);
});

test("review --print-args includes the diff in the prompt and a model alias is resolved", () => {
  const repo = makeRepo({
    files: { "src/foo.js": "export const x = 1;\n" },
    modify: { "src/foo.js": "export const x = 2;\n" },
  });
  const r = runCompanion(["review", "--model", "sonnet", "--effort", "low", "--print-args"], { cwd: repo });
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  const parsed = JSON.parse(r.stdout);
  assert.equal(parsed.bin, "claude");
  // Confirm flags are present and ordered before the prompt body.
  assert.ok(parsed.args.includes("--print"));
  assert.ok(parsed.args.includes("--model"));
  const modelIdx = parsed.args.indexOf("--model");
  assert.equal(parsed.args[modelIdx + 1], "claude-sonnet-4-6");
  const effortIdx = parsed.args.indexOf("--effort");
  assert.equal(parsed.args[effortIdx + 1], "low");
  // Last arg is the prompt body — should mention the file and contain the diff.
  const prompt = parsed.args[parsed.args.length - 1];
  assert.match(prompt, /src\/foo\.js/);
  assert.match(prompt, /-export const x = 1/);
  assert.match(prompt, /\+export const x = 2/);
});

test("review --base passes through into the diff scope", () => {
  const repo = makeRepo({
    files: { "a.txt": "1\n" },
    modify: {},
  });
  // Create a base branch divergence:
  spawnSync("git", ["-C", repo, "checkout", "-q", "-b", "feature"]);
  writeFileSync(join(repo, "a.txt"), "2\n");
  spawnSync("git", ["-C", repo, "commit", "-q", "-am", "feat"]);
  // run review with --base main (initial branch is "master" or "main" depending on git config)
  const baseBranch = spawnSync("git", ["-C", repo, "rev-parse", "--verify", "main"]).status === 0 ? "main" : "master";
  const r = runCompanion(["review", "--base", baseBranch, "--print-args"], { cwd: repo });
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  const parsed = JSON.parse(r.stdout);
  const prompt = parsed.args[parsed.args.length - 1];
  assert.match(prompt, /Comparing branch.*against base.*\b(main|master)\b/);
});

test("review fails outside a git repo", () => {
  const dir = mkdtempSync(join(tmpdir(), "nonrepo-"));
  const r = runCompanion(["review"], { cwd: dir });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /not inside a git repository/);
});

test("review rejects an invalid --effort", () => {
  const repo = makeRepo({
    files: { "a.txt": "1\n" },
    modify: { "a.txt": "2\n" },
  });
  const r = runCompanion(["review", "--effort", "ludicrous"], { cwd: repo });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /invalid --effort/);
});
