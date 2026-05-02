// Output rendering helpers for slash-command surfaces.
// Codex slash commands receive raw stdout — keep formatting plain ASCII / markdown.

export function renderSetupReport({ claude, auth }) {
  const lines = [];
  if (claude.ok) {
    lines.push(`claude binary: OK (${claude.version})`);
  } else {
    lines.push(`claude binary: MISSING — ${claude.error}`);
    lines.push("Install with: npm install -g @anthropic-ai/claude-code");
  }
  if (auth.ok) {
    lines.push(`auth: OK (${auth.mode}) — ${auth.detail}`);
  } else {
    lines.push(`auth: MISSING — ${auth.detail}`);
    lines.push("Sign in with: claude login   (or set ANTHROPIC_API_KEY)");
  }
  if (claude.ok && auth.ok) {
    lines.push("");
    lines.push("Ready. Try: /claude:review");
  }
  return lines.join("\n");
}

export function renderJson(obj) {
  return JSON.stringify(obj, null, 2);
}

export function renderJobsTable(jobs) {
  if (jobs.length === 0) return "No Claude jobs recorded for this repo.";
  const rows = [
    ["JOB ID", "KIND", "STATUS", "STARTED", "ENDED", "BRANCH"],
    ...jobs.map((j) => [
      j.id,
      j.kind ?? "-",
      j.derived_status ?? j.status ?? "-",
      shortIso(j.started_at),
      shortIso(j.ended_at),
      j.branch ?? "-",
    ]),
  ];
  const widths = rows[0].map((_, col) =>
    Math.max(...rows.map((r) => String(r[col] ?? "").length)),
  );
  const fmt = (r) =>
    r.map((cell, i) => String(cell ?? "").padEnd(widths[i])).join("  ");
  return [fmt(rows[0]), "-".repeat(widths.reduce((a, b) => a + b + 2, 0)), ...rows.slice(1).map(fmt)].join("\n");
}

export function renderJobDetail({ job, derived_status, exit_code, stdout, stderr }) {
  const lines = [
    `id:        ${job.id}`,
    `kind:      ${job.kind ?? "-"}`,
    `status:    ${derived_status}`,
    `pid:       ${job.pid ?? "-"}`,
    `branch:    ${job.branch ?? "-"}${job.base ? ` (base: ${job.base})` : ""}`,
    `session:   ${job.session_id ?? "-"}`,
    `started:   ${job.started_at ?? "-"}`,
    `ended:     ${job.ended_at ?? "-"}`,
    `exit:      ${exit_code ?? "-"}`,
    "",
    "--- stdout ---",
    stdout.trim() || "(empty)",
  ];
  if (stderr.trim()) {
    lines.push("", "--- stderr ---", stderr.trim());
  }
  if (job.session_id && (derived_status === "done" || derived_status === "failed")) {
    lines.push("", `Resume in Claude with: claude --resume ${job.session_id}`);
  }
  return lines.join("\n");
}

function shortIso(s) {
  if (!s) return "-";
  // 2026-05-02T14:23:51.123Z -> 05-02 14:23
  const m = s.match(/^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  return m ? `${m[1]}-${m[2]} ${m[3]}:${m[4]}` : s;
}
