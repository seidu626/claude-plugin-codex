import { runSync } from "./process.mjs";

// Detect whether we're inside a git repo. Returns the repo root path or null.
export function gitRepoRoot(cwd = process.cwd()) {
  const r = runSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"]);
  if (r.code !== 0) return null;
  return r.stdout.trim() || null;
}

// Current branch (or "HEAD" if detached).
export function gitBranch(cwd = process.cwd()) {
  const r = runSync("git", ["-C", cwd, "rev-parse", "--abbrev-ref", "HEAD"]);
  return r.code === 0 ? r.stdout.trim() : null;
}

// Compose a unified diff for review.
// - If `base` is set: diff between base and HEAD plus uncommitted working tree.
// - Otherwise: uncommitted working tree (staged + unstaged).
// `pathSpec` lets the caller restrict scope.
export function gitDiff({ cwd = process.cwd(), base = null, pathSpec = [] } = {}) {
  const args = ["-C", cwd, "diff", "--no-color"];
  if (base) {
    args.push(`${base}...HEAD`);
  } else {
    args.push("HEAD");
  }
  if (pathSpec.length) {
    args.push("--", ...pathSpec);
  }
  const r = runSync("git", args);
  if (r.code !== 0) {
    return { ok: false, error: r.stderr.trim() || `git diff exited ${r.code}` };
  }
  return { ok: true, diff: r.stdout };
}

// Files changed (paths only) in the same scope as gitDiff above.
export function gitChangedFiles({ cwd = process.cwd(), base = null } = {}) {
  const args = ["-C", cwd, "diff", "--name-only"];
  args.push(base ? `${base}...HEAD` : "HEAD");
  const r = runSync("git", args);
  if (r.code !== 0) return [];
  return r.stdout.split("\n").map((s) => s.trim()).filter(Boolean);
}
