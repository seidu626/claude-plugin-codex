import { jobPaths, writeJob, readJob, readExitCode, readStdout, readStderr } from "./state.mjs";
import { pidAlive, spawnDetached } from "./process.mjs";

// Compute the effective status of a tracked job by combining the recorded
// state with live filesystem signals (sentinel exitcode file + pid liveness).
//
// Possible derived statuses:
//   running   — pid alive, no exitcode yet
//   done      — exitcode exists and == 0
//   failed    — exitcode exists and != 0
//   cancelled — explicitly recorded
//   crashed   — pid not alive, no exitcode (process died without writing sentinel)
export function deriveStatus(repoRoot, job) {
  if (job.status === "cancelled") return "cancelled";
  const exit = readExitCode(repoRoot, job.id);
  if (exit !== null) return exit === 0 ? "done" : "failed";
  if (job.pid && pidAlive(job.pid)) return "running";
  return "crashed";
}

// Start a background claude job. Returns the recorded job object.
//
// The wrapped command is a tiny bash one-liner so we get the claude exit code
// captured into a sentinel file. claude args are passed positionally so they
// do not need shell quoting.
export function startBackgroundJob({
  repoRoot,
  job, // { id, kind, session_id, branch, base, started_at, ... }
  claudeBin,
  claudeArgs,
}) {
  const paths = jobPaths(repoRoot, job.id);
  // Persist the initial state so status can find it even if the spawn races.
  const enriched = {
    ...job,
    status: "running",
    cwd: repoRoot,
    args: claudeArgs,
    stdout_path: paths.stdout,
    stderr_path: paths.stderr,
    exitcode_path: paths.exitcode,
  };
  writeJob(repoRoot, enriched);

  // bash -c '"$CLAUDE_BIN" "$@" >"$STDOUT" 2>"$STDERR"; printf %s "$?" >"$EXITFILE"'
  // The `--` after the script is required so `bash` treats the rest as $0,$1,...
  const wrapper =
    'CLAUDE_BIN="$1"; STDOUT="$2"; STDERR="$3"; EXITFILE="$4"; ' +
    'shift 4; "$CLAUDE_BIN" "$@" >>"$STDOUT" 2>>"$STDERR"; ' +
    'printf %s "$?" >"$EXITFILE"';
  const wrappedArgs = [
    "-c",
    wrapper,
    "--",
    claudeBin,
    paths.stdout,
    paths.stderr,
    paths.exitcode,
    ...claudeArgs,
  ];
  const { pid } = spawnDetached("bash", wrappedArgs, { cwd: repoRoot });
  enriched.pid = pid;
  writeJob(repoRoot, enriched);
  return enriched;
}

// Cancel a running job. Returns the updated job or null if not found.
export function cancelJob(repoRoot, jobId) {
  const r = readJob(repoRoot, jobId);
  if (!r) return null;
  const { job } = r;
  if (job.pid && pidAlive(job.pid)) {
    try {
      process.kill(job.pid, "SIGTERM");
    } catch {
      // ignore — best effort
    }
  }
  job.status = "cancelled";
  job.ended_at = new Date().toISOString();
  writeJob(repoRoot, job);
  return job;
}

// Materialize the final result for a finished job: its full stdout plus
// session id (when available).
export function finalResult(repoRoot, jobId) {
  const r = readJob(repoRoot, jobId);
  if (!r) return null;
  return {
    job: r.job,
    derived_status: deriveStatus(repoRoot, r.job),
    exit_code: readExitCode(repoRoot, jobId),
    stdout: readStdout(repoRoot, jobId),
    stderr: readStderr(repoRoot, jobId),
  };
}
