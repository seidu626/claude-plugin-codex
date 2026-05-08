#!/usr/bin/env bash
# Install claude-plugin-codex into the local Codex layout.
#
# What this does:
# - registers this repo as an enabled local Codex plugin
# - symlinks each prompts/*.md       into ~/.codex/prompts/  (slash commands)
# - symlinks each skills/<name>/     into ~/.codex/skills/<name>
#   (skill agent metadata lives at skills/<name>/agents/openai.yaml,
#    matching the codex-security plugin convention.)
# - leaves scripts/ in place; prompts dispatch via $CLAUDE_PLUGIN_CODEX_ROOT
#
# Idempotent: re-running updates symlinks; existing non-symlink files are
# preserved with a warning.
#
# Usage:
#   bash install.sh              # install or refresh symlinks
#   bash install.sh --uninstall  # remove symlinks owned by this repo

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CODEX_HOME="${CODEX_HOME:-$HOME/.codex}"
PROMPTS_DIR="$CODEX_HOME/prompts"
SKILLS_DIR="$CODEX_HOME/skills"
CONFIG_FILE="$CODEX_HOME/config.toml"
PLUGIN_NAME="claude-plugin-codex"
MARKETPLACE_NAME="claude-plugin-codex-local"
LOCAL_MARKETPLACE_ROOT="$CODEX_HOME/.tmp/local-marketplaces/$PLUGIN_NAME"
LOCAL_MARKETPLACE_PLUGIN="$LOCAL_MARKETPLACE_ROOT/plugins/$PLUGIN_NAME"

UNINSTALL=0
if [[ "${1:-}" == "--uninstall" ]]; then UNINSTALL=1; fi

mkdir -p "$PROMPTS_DIR" "$SKILLS_DIR" "$(dirname "$CONFIG_FILE")"

PLUGIN_VERSION="$(
  REPO_ROOT="$REPO_ROOT" node -e 'const fs=require("fs"); const path=require("path"); const p=JSON.parse(fs.readFileSync(path.join(process.env.REPO_ROOT,".codex-plugin/plugin.json"),"utf8")); process.stdout.write(p.version || "local");' \
    2>/dev/null
)"
PLUGIN_CACHE_DIR="$CODEX_HOME/plugins/cache/$MARKETPLACE_NAME/$PLUGIN_NAME/$PLUGIN_VERSION"

link_one() {
  local src="$1" target="$2" label="$3"
  if [[ "$UNINSTALL" -eq 1 ]]; then
    if [[ -L "$target" ]] && [[ "$(readlink "$target")" == "$src" ]]; then
      rm "$target"
      echo "removed $label: $target"
    fi
    return 0
  fi
  if [[ -e "$target" && ! -L "$target" ]]; then
    echo "WARNING: $target exists and is not a symlink — skipping $label"
    return 0
  fi
  ln -sfn "$src" "$target"
  echo "linked  $label: $target -> $src"
}

install_plugin_registry() {
  mkdir -p "$LOCAL_MARKETPLACE_ROOT/.agents/plugins" "$LOCAL_MARKETPLACE_ROOT/plugins"
  ln -sfn "$REPO_ROOT" "$LOCAL_MARKETPLACE_PLUGIN"
  mkdir -p "$(dirname "$PLUGIN_CACHE_DIR")"
  ln -sfn "$REPO_ROOT" "$PLUGIN_CACHE_DIR"
  cat > "$LOCAL_MARKETPLACE_ROOT/.agents/plugins/marketplace.json" <<JSON
{
  "name": "$MARKETPLACE_NAME",
  "interface": {
    "displayName": "Local"
  },
  "plugins": [
    {
      "name": "$PLUGIN_NAME",
      "source": {
        "source": "local",
        "path": "./plugins/$PLUGIN_NAME"
      },
      "policy": {
        "installation": "AVAILABLE",
        "authentication": "ON_INSTALL"
      },
      "category": "Engineering"
    }
  ]
}
JSON

  touch "$CONFIG_FILE"
  CONFIG_FILE="$CONFIG_FILE" \
  PLUGIN_NAME="$PLUGIN_NAME" \
  MARKETPLACE_NAME="$MARKETPLACE_NAME" \
  LOCAL_MARKETPLACE_ROOT="$LOCAL_MARKETPLACE_ROOT" \
  node <<'NODE'
const fs = require("fs");

const file = process.env.CONFIG_FILE;
const pluginName = process.env.PLUGIN_NAME;
const marketplaceName = process.env.MARKETPLACE_NAME;
const marketplaceRoot = process.env.LOCAL_MARKETPLACE_ROOT;
const pluginHeader = `[plugins."${pluginName}@${marketplaceName}"]`;
const marketplaceHeader = `[marketplaces.${marketplaceName}]`;
const now = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

let text = fs.readFileSync(file, "utf8");

function upsertSection(input, header, body) {
  const escaped = header.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?:^|\\n)${escaped}\\n[\\s\\S]*?(?=\\n\\[[^\\n]+\\]|$)`);
  const replacement = `${header}\n${body}`;
  if (re.test(input)) {
    return input.replace(re, (match) => {
      const prefix = match.startsWith("\n") ? "\n" : "";
      return prefix + replacement;
    });
  }
  const sep = input.endsWith("\n") || input.length === 0 ? "" : "\n";
  return `${input}${sep}\n${replacement}\n`;
}

text = upsertSection(text, pluginHeader, "enabled = true\n");
text = upsertSection(
  text,
  marketplaceHeader,
  `last_updated = "${now}"\nsource_type = "local"\nsource = ${JSON.stringify(marketplaceRoot)}\n`,
);

fs.writeFileSync(file, text);
NODE

  echo "registered plugin: $PLUGIN_NAME@$MARKETPLACE_NAME"
  echo "marketplace: $LOCAL_MARKETPLACE_ROOT"
  echo "cache: $PLUGIN_CACHE_DIR -> $REPO_ROOT"
}

uninstall_plugin_registry() {
  if [[ -L "$PLUGIN_CACHE_DIR" ]] && [[ "$(readlink "$PLUGIN_CACHE_DIR")" == "$REPO_ROOT" ]]; then
    rm "$PLUGIN_CACHE_DIR"
    echo "removed plugin cache: $PLUGIN_CACHE_DIR"
  fi
  if [[ -L "$LOCAL_MARKETPLACE_PLUGIN" ]] && [[ "$(readlink "$LOCAL_MARKETPLACE_PLUGIN")" == "$REPO_ROOT" ]]; then
    rm "$LOCAL_MARKETPLACE_PLUGIN"
    echo "removed marketplace plugin link: $LOCAL_MARKETPLACE_PLUGIN"
  fi
  if [[ -f "$CONFIG_FILE" ]]; then
    CONFIG_FILE="$CONFIG_FILE" \
    PLUGIN_NAME="$PLUGIN_NAME" \
    MARKETPLACE_NAME="$MARKETPLACE_NAME" \
    node <<'NODE'
const fs = require("fs");

const file = process.env.CONFIG_FILE;
const pluginName = process.env.PLUGIN_NAME;
const marketplaceName = process.env.MARKETPLACE_NAME;
const pluginHeader = `[plugins."${pluginName}@${marketplaceName}"]`;
const marketplaceHeader = `[marketplaces.${marketplaceName}]`;

let text = fs.readFileSync(file, "utf8");

function removeSection(input, header) {
  const escaped = header.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?:^|\\n)${escaped}\\n[\\s\\S]*?(?=\\n\\[[^\\n]+\\]|$)`);
  return input.replace(re, (match) => (match.startsWith("\n") ? "\n" : ""));
}

text = removeSection(text, pluginHeader);
text = removeSection(text, marketplaceHeader);
fs.writeFileSync(file, text.replace(/\n{3,}/g, "\n\n"));
NODE
    echo "unregistered plugin: $PLUGIN_NAME@$MARKETPLACE_NAME"
  fi
}

# Prompts
for src in "$REPO_ROOT"/prompts/*.md; do
  [[ -e "$src" ]] || continue
  link_one "$src" "$PROMPTS_DIR/$(basename "$src")" "prompt"
done

# Skills (each skill is a directory; agent yaml lives inside the skill dir)
for src in "$REPO_ROOT"/skills/*/; do
  [[ -d "$src" ]] || continue
  src_clean="${src%/}"
  link_one "$src_clean" "$SKILLS_DIR/$(basename "$src_clean")" "skill"
done

if [[ "$UNINSTALL" -eq 1 ]]; then
  uninstall_plugin_registry
else
  install_plugin_registry
fi

if [[ "$UNINSTALL" -eq 1 ]]; then
  echo
  echo "Uninstall complete."
else
  echo
  echo "Install complete."
  echo
  echo "Next steps:"
  echo "  1. Set CLAUDE_PLUGIN_CODEX_ROOT=$REPO_ROOT in your shell rc."
  echo "  2. Inside Codex, run /claude:setup to verify readiness."
fi
