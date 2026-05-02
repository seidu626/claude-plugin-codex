// Tiny fake `claude` binary used by tests. Echoes a fixed version string and exits 0.
// The test harness writes this file to a tmp dir and prepends the dir to PATH.

import { writeFileSync, chmodSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function makeFakeClaude({ version = "9.9.9 (Claude Code)", exitCode = 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "fake-claude-"));
  const path = join(dir, "claude");
  const script = `#!/usr/bin/env node
const v = ${JSON.stringify(version)};
const code = ${exitCode};
if (process.argv.includes("--version")) {
  process.stdout.write(v + "\\n");
  process.exit(code);
}
process.stderr.write("fake-claude: unsupported invocation\\n");
process.exit(2);
`;
  writeFileSync(path, script);
  chmodSync(path, 0o755);
  return { dir, path };
}
