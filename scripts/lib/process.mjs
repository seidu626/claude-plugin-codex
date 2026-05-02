import { spawn, spawnSync } from "node:child_process";
import { openSync } from "node:fs";

export function runSync(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "utf8",
    ...opts,
  });
  return {
    code: r.status ?? -1,
    stdout: (r.stdout ?? "").toString(),
    stderr: (r.stderr ?? "").toString(),
    error: r.error,
  };
}

export function runForeground(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: ["ignore", "inherit", "inherit"],
      ...opts,
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? -1 }));
  });
}

// Spawn a detached background process whose stdout/stderr go to the given file
// paths. Caller is responsible for ensuring the parent dirs exist. Returns the
// PID of the spawned process; the parent does not wait for it.
export function spawnDetached(cmd, args, { stdoutPath, stderrPath, cwd, env } = {}) {
  const stdout = stdoutPath ? openSync(stdoutPath, "a") : "ignore";
  const stderr = stderrPath ? openSync(stderrPath, "a") : "ignore";
  const child = spawn(cmd, args, {
    detached: true,
    stdio: ["ignore", stdout, stderr],
    cwd,
    env: env ?? process.env,
  });
  child.unref();
  return { pid: child.pid };
}

// Returns true if the given pid is alive. Sends signal 0, which never actually
// signals; we use it purely for liveness probing.
export function pidAlive(pid) {
  if (!pid || typeof pid !== "number") return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM"; // permission error means it's alive
  }
}
