#!/usr/bin/env bash
# Install the claude-plugin-codex surface into the local Codex layout.
#
# What this does:
# - symlinks each prompts/*.md       into ~/.codex/prompts/
# - symlinks each agents/*.yaml      into ~/.codex/agents/
# - symlinks each skills/<name>/     into ~/.codex/skills/<name>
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
AGENTS_DIR="$CODEX_HOME/agents"
SKILLS_DIR="$CODEX_HOME/skills"

UNINSTALL=0
if [[ "${1:-}" == "--uninstall" ]]; then UNINSTALL=1; fi

mkdir -p "$PROMPTS_DIR" "$AGENTS_DIR" "$SKILLS_DIR"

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

# Prompts
for src in "$REPO_ROOT"/prompts/*.md; do
  [[ -e "$src" ]] || continue
  link_one "$src" "$PROMPTS_DIR/$(basename "$src")" "prompt"
done

# Agents
for src in "$REPO_ROOT"/agents/*.yaml; do
  [[ -e "$src" ]] || continue
  link_one "$src" "$AGENTS_DIR/$(basename "$src")" "agent"
done

# Skills (each skill is a directory)
for src in "$REPO_ROOT"/skills/*/; do
  [[ -d "$src" ]] || continue
  src_clean="${src%/}"
  link_one "$src_clean" "$SKILLS_DIR/$(basename "$src_clean")" "skill"
done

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
