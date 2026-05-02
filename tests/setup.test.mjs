import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { makeFakeClaude } from "./fake-claude-fixture.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const COMPANION = join(HERE, "..", "scripts", "claude-companion.mjs");

function runCompanion(args, env = {}) {
  return spawnSync(process.execPath, [COMPANION, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

test("companion reports version", () => {
  const r = runCompanion(["version"]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /claude-companion \d+\.\d+\.\d+/);
});

test("setup --json returns ready=true with fake claude + api key", () => {
  const fake = makeFakeClaude({ version: "9.9.9 (Claude Code)" });
  const r = runCompanion(["setup", "--json"], {
    PATH: `${fake.dir}:${process.env.PATH}`,
    ANTHROPIC_API_KEY: "sk-test-fixture",
  });
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  const parsed = JSON.parse(r.stdout);
  assert.equal(parsed.ready, true);
  assert.equal(parsed.claude.ok, true);
  assert.equal(parsed.claude.version, "9.9.9");
  assert.equal(parsed.auth.ok, true);
  assert.equal(parsed.auth.mode, "api-key");
});

test("setup --json reports missing claude when binary absent", () => {
  const r = runCompanion(["setup", "--json"], {
    PATH: "/nonexistent",
    HOME: "/nonexistent-home",
    ANTHROPIC_API_KEY: "",
  });
  assert.notEqual(r.status, 0);
  const parsed = JSON.parse(r.stdout);
  assert.equal(parsed.ready, false);
  assert.equal(parsed.claude.ok, false);
});

test("setup human-readable report includes Ready when both checks pass", () => {
  const fake = makeFakeClaude({ version: "2.1.126 (Claude Code)" });
  const r = runCompanion(["setup"], {
    PATH: `${fake.dir}:${process.env.PATH}`,
    ANTHROPIC_API_KEY: "sk-test-fixture",
  });
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
  assert.match(r.stdout, /claude binary: OK \(2\.1\.126\)/);
  assert.match(r.stdout, /auth: OK \(api-key\)/);
  assert.match(r.stdout, /Ready/);
});

test("unknown subcommand exits 2 with usage", () => {
  const r = runCompanion(["wat"]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Unknown subcommand: wat/);
});
