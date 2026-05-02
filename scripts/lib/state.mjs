import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash, randomBytes } from "node:crypto";

// State layout:
//   $CLAUDE_PLUGIN_CODEX_STATE / <repo-hash> / <job-id>.json
//                                              <job-id>.stdout
//                                              <job-id>.stderr
//                                              <job-id>.exitcode

export function stateRoot() {
  return (
    process.env.CLAUDE_PLUGIN_CODEX_STATE ||
    join(homedir(), ".codex", "state", "claude-companion")
  );
}

export function repoStateDir(repoRoot) {
  const hash = createHash("sha1").update(repoRoot).digest("hex").slice(0, 12);
  const dir = join(stateRoot(), hash);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function newJobId() {
  return "task-" + randomBytes(4).toString("hex");
}

export function newSessionId() {
  // RFC 4122 v4 UUID
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function jobPaths(repoRoot, jobId) {
  const dir = repoStateDir(repoRoot);
  return {
    dir,
    state: join(dir, `${jobId}.json`),
    stdout: join(dir, `${jobId}.stdout`),
    stderr: join(dir, `${jobId}.stderr`),
    exitcode: join(dir, `${jobId}.exitcode`),
  };
}

export function writeJob(repoRoot, job) {
  const paths = jobPaths(repoRoot, job.id);
  writeFileSync(paths.state, JSON.stringify(job, null, 2) + "\n");
  return paths;
}

export function readJob(repoRoot, jobId) {
  const paths = jobPaths(repoRoot, jobId);
  if (!existsSync(paths.state)) return null;
  try {
    const job = JSON.parse(readFileSync(paths.state, "utf8"));
    return { job, paths };
  } catch {
    return null;
  }
}

export function listJobs(repoRoot) {
  const dir = repoStateDir(repoRoot);
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  const jobs = [];
  for (const name of entries) {
    if (!name.endsWith(".json")) continue;
    const jobId = name.slice(0, -".json".length);
    const r = readJob(repoRoot, jobId);
    if (!r) continue;
    const mtime = statSync(r.paths.state).mtimeMs;
    jobs.push({ ...r.job, _mtime: mtime });
  }
  jobs.sort((a, b) => b._mtime - a._mtime);
  return jobs;
}

export function latestJob(repoRoot) {
  const all = listJobs(repoRoot);
  return all[0] ?? null;
}

export function readExitCode(repoRoot, jobId) {
  const { exitcode } = jobPaths(repoRoot, jobId);
  if (!existsSync(exitcode)) return null;
  const raw = readFileSync(exitcode, "utf8").trim();
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function readStdout(repoRoot, jobId) {
  const { stdout } = jobPaths(repoRoot, jobId);
  if (!existsSync(stdout)) return "";
  return readFileSync(stdout, "utf8");
}

export function readStderr(repoRoot, jobId) {
  const { stderr } = jobPaths(repoRoot, jobId);
  if (!existsSync(stderr)) return "";
  return readFileSync(stderr, "utf8");
}
