import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { runSync } from "./process.mjs";

// Detect the local `claude` binary. Returns { ok, path?, version?, error? }.
export function detectClaude(claudeBin = process.env.CLAUDE_BIN || "claude") {
  const r = runSync(claudeBin, ["--version"]);
  if (r.code !== 0) {
    return { ok: false, error: r.stderr.trim() || `claude --version exited ${r.code}` };
  }
  const out = r.stdout.trim();
  // Output looks like: "2.1.126 (Claude Code)"
  const match = out.match(/^(\S+)/);
  return { ok: true, version: match ? match[1] : out, raw: out };
}

// Best-effort auth check. Returns { ok, mode, detail? }.
// mode is one of: "api-key", "oauth", "unknown", "none".
export function detectAuth() {
  if (process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY.length > 0) {
    return { ok: true, mode: "api-key", detail: "ANTHROPIC_API_KEY set in env" };
  }
  const credPath = join(homedir(), ".claude", ".credentials.json");
  if (existsSync(credPath)) {
    try {
      const raw = readFileSync(credPath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed.claudeAiOauth) {
        return { ok: true, mode: "oauth", detail: `oauth credentials at ${credPath}` };
      }
      if (parsed.apiKey) {
        return { ok: true, mode: "api-key", detail: `api key in ${credPath}` };
      }
      return { ok: true, mode: "unknown", detail: `credentials file at ${credPath}` };
    } catch {
      return { ok: true, mode: "unknown", detail: `unparsable credentials at ${credPath}` };
    }
  }
  // Some installs keep auth in keychain only — claude --print will prompt or fail.
  return { ok: false, mode: "none", detail: "no ANTHROPIC_API_KEY and no ~/.claude/.credentials.json" };
}

// Map friendly model aliases to the canonical model id Claude expects.
// Pass through anything that doesn't match a known alias.
export function resolveModel(alias) {
  if (!alias) return undefined;
  const map = {
    opus: "claude-opus-4-7",
    sonnet: "claude-sonnet-4-6",
    haiku: "claude-haiku-4-5-20251001",
  };
  return map[alias] ?? alias;
}

export const VALID_EFFORT = new Set(["low", "medium", "high", "xhigh", "max"]);
export const VALID_PERMISSION_MODES = new Set([
  "acceptEdits",
  "auto",
  "bypassPermissions",
  "default",
  "dontAsk",
  "plan",
]);

// Build the argv for a `claude --print` invocation.
// Returns an array of args (binary name not included).
export function buildClaudeArgs({
  prompt,
  model,
  effort,
  permissionMode,
  sessionId,
  resume,
  outputFormat = "text",
  appendSystemPrompt,
  bare = false,
  noSessionPersistence = false,
  addDirs = [],
} = {}) {
  const args = ["--print"];
  if (outputFormat && outputFormat !== "text") {
    args.push("--output-format", outputFormat);
  }
  const resolvedModel = resolveModel(model);
  if (resolvedModel) args.push("--model", resolvedModel);
  if (effort) {
    if (!VALID_EFFORT.has(effort)) {
      throw new Error(`invalid --effort '${effort}'; expected one of ${[...VALID_EFFORT].join(", ")}`);
    }
    args.push("--effort", effort);
  }
  if (permissionMode) {
    if (!VALID_PERMISSION_MODES.has(permissionMode)) {
      throw new Error(`invalid --permission-mode '${permissionMode}'`);
    }
    args.push("--permission-mode", permissionMode);
  }
  if (sessionId) args.push("--session-id", sessionId);
  if (resume) args.push("--resume", resume);
  if (appendSystemPrompt) args.push("--append-system-prompt", appendSystemPrompt);
  if (bare) args.push("--bare");
  if (noSessionPersistence) args.push("--no-session-persistence");
  for (const d of addDirs) args.push("--add-dir", d);
  if (prompt !== undefined && prompt !== null) {
    args.push(prompt);
  }
  return args;
}
