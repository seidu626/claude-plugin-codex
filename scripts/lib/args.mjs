// Lightweight argv parsing helpers. Zero deps.
//
// Recognised conventions:
// - boolean flags are listed in the `booleans` set (e.g. --background, --json)
// - value flags take the next token (e.g. --model sonnet)
// - everything else is collected as positional `rest` text

export function parseArgv(argv, { booleans = new Set(), values = new Set() } = {}) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === "--") {
      rest.push(...argv.slice(i + 1));
      break;
    }
    if (!tok.startsWith("--")) {
      rest.push(tok);
      continue;
    }
    const eq = tok.indexOf("=");
    const name = eq === -1 ? tok.slice(2) : tok.slice(2, eq);
    const inline = eq === -1 ? null : tok.slice(eq + 1);
    if (booleans.has(name)) {
      flags[name] = inline === null ? true : inline !== "false";
      continue;
    }
    if (values.has(name)) {
      flags[name] = inline ?? argv[++i];
      continue;
    }
    // Unknown long flag — treat as value flag if next token exists and isn't a flag.
    if (inline !== null) {
      flags[name] = inline;
      continue;
    }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[name] = next;
      i++;
    } else {
      flags[name] = true;
    }
  }
  return { flags, rest };
}

// Drop CLI-only routing flags from a request before forwarding to claude.
// Returns the cleaned positional text.
export function stripRoutingFlags(rest) {
  return rest.join(" ").trim();
}
